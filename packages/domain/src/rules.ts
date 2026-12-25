import { foodType, fromCelsius, needsDate, needsTemperature, requiredFacts } from './food.ts';
import type { PolicyPack } from './packs/index.ts';
import { localParts } from './time.ts';
import type { Decision, LineFacts, OpenWarning } from './types.ts';

/*
 * The only place that decides ALLOW, HOLD or BLOCK.
 * Pure: no clock, no network, no model text, and no parameter that skips or softens a rule.
 */
export type RuleId = 'R1' | 'R2' | 'R3' | 'R4' | 'R5' | 'R6' | 'R7' | 'R8' | 'R9' | 'R10' | 'R12' | 'R13' | 'J1';
export type ReasonCode =
  | 'ok' | 'item_not_allowed' | 'filling_not_allowed' | 'needs_chilling' | 'date_passed' | 'date_quality_check' | 'date_quality_failed' | 'date_unreadable'
  | 'too_old' | 'bake_time_future' | 'missing' | 'quantity_not_positive' | 'open_warning' | 'not_confirmed' | 'no_lines' | 'spoilage'
  | 'allergens_unknown' | 'allergens_still_unknown' | 'allergens_implausible' | 'already_served' | 'home_made' | 'packaging_damaged' | 'left_unattended'
  | 'date_required' | 'not_sealed' | 'too_long_warm' | 'needs_cold' | 'too_warm' | 'not_hot_enough' | 'trip_too_long' | 'raw_milk'
  | 'dropoff_too_late' | 'pickup_too_late' | 'receiver_hours_unknown' | 'nonprofit_unknown';

export interface RuleResult { ruleId: RuleId; lineId: string | null; outcome: Decision | 'PASS'; reason: ReasonCode; params: Record<string, string | number> }
export interface RuleContext {
  now: string;
  timeZone: string;
  pickupAt: string;
  dropoffAt: string;
  pickupWindowEnd: string | null;
  receiverClosesAt: string | null;
  openWarnings: readonly OpenWarning[];
  receiver: { id: string; nonprofit: boolean | null } | null;
  confirmedByHuman: boolean;
}
export interface RuleReport {
  decision: Decision;
  lines: { lineId: string; decision: Decision }[];
  results: RuleResult[];
  packId: string;
  packVersion: string;
  evaluatedAt: string;
}

const RANK: Record<RuleResult['outcome'], number> = { PASS: 0, ALLOW: 0, HOLD: 1, BLOCK: 2 };
const worst = (rs: readonly RuleResult[]): Decision => {
  const m = Math.max(0, ...rs.map((r) => RANK[r.outcome]));
  return m === 2 ? 'BLOCK' : m === 1 ? 'HOLD' : 'ALLOW';
};
const HOUR = 3_600_000;
/** One decimal, so 2.4 hours never reads as the 2 that would have been fine. */
const hours = (ms: number) => Math.round((ms / HOUR) * 10) / 10;

export function evaluateRules(lines: readonly LineFacts[], pack: PolicyPack, ctx: RuleContext): RuleReport {
  const results: RuleResult[] = [];
  const perLine = lines.map((line) => {
    const own = evaluateLine(line, pack, ctx);
    results.push(...own);
    return { lineId: line.lineId, own };
  });
  const shared = evaluateShared(lines, pack, ctx);
  results.push(...shared);

  const sharedDecision = worst(shared);
  const lineDecisions = perLine.map(({ lineId, own }) => ({ lineId, decision: worst([...own, ...shared]) }));
  const decision: Decision =
    sharedDecision !== 'ALLOW' ? sharedDecision
      : lineDecisions.some((l) => l.decision === 'HOLD') ? 'HOLD'
        : lineDecisions.some((l) => l.decision === 'ALLOW') ? 'ALLOW' : 'BLOCK';
  return { decision, lines: lineDecisions, results, packId: pack.id, packVersion: pack.version, evaluatedAt: ctx.now };
}

function evaluateLine(l: LineFacts, pack: PolicyPack, ctx: RuleContext): RuleResult[] {
  const out: RuleResult[] = [];
  const add = (ruleId: RuleId, outcome: RuleResult['outcome'], reason: ReasonCode, params: RuleResult['params'] = {}) => out.push({ ruleId, lineId: l.lineId, outcome, reason, params });
  const pass = (ruleId: RuleId) => { if (!out.some((r) => r.ruleId === ruleId)) add(ruleId, 'PASS', 'ok'); };
  const type = foodType(l.itemCode), baked = type === 'bakery' || type === null, warm = pack.temperature;
  const shown = (c: number, limit: number) => ({ degrees: fromCelsius(c, warm.scale), limit: fromCelsius(limit, warm.scale), scale: warm.scale });

  if (l.itemCode !== null && !pack.allowedItems.includes(l.itemCode)) add('R1', 'BLOCK', 'item_not_allowed', { item: l.itemCode });
  pass('R1');

  if (baked) for (const f of l.fillings ?? []) if (pack.blockedFillings.includes(f)) add('R2', 'BLOCK', 'filling_not_allowed', { filling: f });
  if (baked && l.needsChilling === true) add('R2', 'BLOCK', 'needs_chilling');
  if (baked) pass('R2');

  const d = l.printedDate;
  if (d === null && needsDate(type)) add('R3', 'HOLD', 'date_required');
  else if (d?.kind === 'unreadable') add('R3', 'HOLD', 'date_unreadable');
  else if (d && d.date < localParts(ctx.dropoffAt, ctx.timeZone).date) {
    if (pack.passedDate[d.kind] === 'BLOCK') add('R3', 'BLOCK', 'date_passed', { date: d.date });
    else if (l.qualityInspection === null) add('R3', 'HOLD', 'date_quality_check', { date: d.date });
    else if (!l.qualityInspection.ok) add('R3', 'BLOCK', 'date_quality_failed', { date: d.date });
  }
  pass('R3');

  const age = l.bakedAt === null ? null : (Date.parse(ctx.dropoffAt) - Date.parse(l.bakedAt)) / HOUR;
  if (age !== null && (baked || type === 'cooked')) {
    const dated = l.packaged === true && d !== null && d.kind !== 'unreadable';
    if (!Number.isFinite(age)) add('R4', 'HOLD', 'missing', { field: 'bakedAt' });
    else if (Date.parse(l.bakedAt!) > Date.parse(ctx.now)) add('R4', 'HOLD', 'bake_time_future');
    else if (type === 'cooked') { if (l.storage === 'fridge' && age > warm.cookedFridgeHours) add('R4', 'BLOCK', 'too_old', { hours: Math.floor(age), limit: warm.cookedFridgeHours }); }
    else if (!dated && age > pack.maxAgeHours) add('R4', 'BLOCK', 'too_old', { hours: Math.floor(age), limit: pack.maxAgeHours });
  }
  if (baked || type === 'cooked') pass('R4');

  for (const field of requiredFacts(l)) if (l[field] === null || l[field] === undefined) add('R5', 'HOLD', 'missing', { field: field === 'bakedAt' && type === 'cooked' ? 'cookedAt' : field });
  if (l.quantity !== null && !(l.quantity > 0)) add('R5', 'HOLD', 'quantity_not_positive');
  for (const w of ctx.openWarnings) if (w.lineId === l.lineId) add('R5', 'HOLD', 'open_warning', { warning: w.code });
  pass('R5');

  for (const s of l.spoilage ?? []) add('R6', 'BLOCK', 'spoilage', { spoilage: s });
  pass('R6');

  if (l.allergens === null || l.allergens === undefined) add('R7', l.allergenCheckExhausted ? 'BLOCK' : 'HOLD', l.allergenCheckExhausted ? 'allergens_still_unknown' : 'allergens_unknown');
  else if (type === 'bakery' && pack.allowedItems.includes(l.itemCode!) && !l.allergens.includes('gluten_wheat')) add('R7', 'HOLD', 'allergens_implausible');
  else if (type === 'dairy' && !l.allergens.includes('milk')) add('R7', 'HOLD', 'allergens_implausible', { expected: 'milk' });
  pass('R7');

  if (l.servedBefore === true) add('R8', 'BLOCK', 'already_served');
  if (l.homeMade === true) add('R8', 'BLOCK', 'home_made');
  pass('R8');

  if (l.packagingDamaged === true) add('R9', 'BLOCK', 'packaging_damaged');
  if (needsDate(type) && l.packaged === false) add('R9', 'BLOCK', 'not_sealed');
  if (l.leftUnattended === true) add('R9', 'BLOCK', 'left_unattended');
  pass('R9');

  if (needsTemperature(type)) {
    if (l.storage === 'room') {
      if (type !== 'cooked') add('R12', 'BLOCK', 'needs_cold');
      else if (age !== null && age > warm.roomMaxHours) add('R12', 'BLOCK', 'too_long_warm', { hours: hours(age * HOUR), limit: warm.roomMaxHours });
    } else if (l.storage === 'hot' && type !== 'cooked') add('R12', 'BLOCK', 'needs_cold');
    else if (typeof l.temperatureC === 'number') {
      if (l.storage === 'fridge' && l.temperatureC > warm.coldMaxC) add('R12', 'BLOCK', 'too_warm', shown(l.temperatureC, warm.coldMaxC));
      if (l.storage === 'hot' && l.temperatureC < warm.hotMinC) add('R12', 'BLOCK', 'not_hot_enough', shown(l.temperatureC, warm.hotMinC));
    }
    const trip = Date.parse(ctx.dropoffAt) - Date.parse(ctx.pickupAt);
    if (trip > warm.roomMaxHours * HOUR) add('R12', 'BLOCK', 'trip_too_long', { hours: hours(trip), limit: warm.roomMaxHours });
    if (l.storage === null || l.storage === undefined || (l.storage !== 'room' && typeof l.temperatureC !== 'number')) add('R12', 'HOLD', 'missing', { field: l.storage ? 'temperatureC' : 'storage' });
    pass('R12');
  }
  if (type === 'dairy') {
    if (l.pasteurised === false) add('R13', 'BLOCK', 'raw_milk');
    pass('R13');
  }
  return out;
}

function evaluateShared(lines: readonly LineFacts[], pack: PolicyPack, ctx: RuleContext): RuleResult[] {
  const out: RuleResult[] = [];
  const add = (ruleId: RuleId, outcome: RuleResult['outcome'], reason: ReasonCode, params: RuleResult['params'] = {}) => out.push({ ruleId, lineId: null, outcome, reason, params });

  if (lines.length === 0) add('R5', 'HOLD', 'no_lines');
  if (ctx.confirmedByHuman !== true) add('R5', 'HOLD', 'not_confirmed');
  for (const w of ctx.openWarnings) if (w.lineId === null || !lines.some((l) => l.lineId === w.lineId)) add('R5', 'HOLD', 'open_warning', { warning: w.code });

  if (ctx.receiverClosesAt === null) add('R10', 'HOLD', 'receiver_hours_unknown');
  else if (Date.parse(ctx.dropoffAt) > Date.parse(ctx.receiverClosesAt)) add('R10', 'BLOCK', 'dropoff_too_late');
  if (ctx.pickupWindowEnd !== null && Date.parse(ctx.pickupAt) > Date.parse(ctx.pickupWindowEnd)) add('R10', 'BLOCK', 'pickup_too_late');
  if (!out.some((r) => r.ruleId === 'R10')) add('R10', 'PASS', 'ok');

  if (pack.requireNonprofitReceiver) add('J1', ctx.receiver?.nonprofit === true ? 'PASS' : 'HOLD', ctx.receiver?.nonprofit === true ? 'ok' : 'nonprofit_unknown');
  return out;
}
