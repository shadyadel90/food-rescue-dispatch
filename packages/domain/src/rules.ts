import type { PolicyPack } from './packs/index.ts';
import { localParts } from './time.ts';
import type { Decision, LineFacts, OpenWarning } from './types.ts';

/*
 * The only place that decides ALLOW, HOLD or BLOCK.
 * Pure: no clock, no network, no model text, and no parameter that skips or softens a rule.
 */
export type RuleId = 'R1' | 'R2' | 'R3' | 'R4' | 'R5' | 'R6' | 'R7' | 'R8' | 'R9' | 'R10' | 'J1';
export type ReasonCode =
  | 'ok' | 'item_not_allowed' | 'filling_not_allowed' | 'needs_chilling' | 'date_passed' | 'date_quality_check' | 'date_quality_failed' | 'date_unreadable'
  | 'too_old' | 'bake_time_future' | 'missing' | 'quantity_not_positive' | 'open_warning' | 'not_confirmed' | 'no_lines' | 'spoilage'
  | 'allergens_unknown' | 'allergens_still_unknown' | 'allergens_implausible' | 'already_served' | 'home_made' | 'packaging_damaged' | 'left_unattended'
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
const REQUIRED = ['itemCode', 'quantity', 'unit', 'fillings', 'needsChilling', 'bakedAt', 'packaged', 'packagingDamaged', 'leftUnattended', 'servedBefore', 'homeMade', 'spoilage'] as const satisfies readonly (keyof LineFacts)[];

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

  if (l.itemCode !== null && !pack.allowedItems.includes(l.itemCode)) add('R1', 'BLOCK', 'item_not_allowed', { item: l.itemCode });
  pass('R1');

  for (const f of l.fillings ?? []) if (pack.blockedFillings.includes(f)) add('R2', 'BLOCK', 'filling_not_allowed', { filling: f });
  if (l.needsChilling === true) add('R2', 'BLOCK', 'needs_chilling');
  pass('R2');

  const d = l.printedDate;
  if (d?.kind === 'unreadable') add('R3', 'HOLD', 'date_unreadable');
  else if (d && d.date < localParts(ctx.dropoffAt, ctx.timeZone).date) {
    if (pack.passedDate[d.kind] === 'BLOCK') add('R3', 'BLOCK', 'date_passed', { date: d.date });
    else if (l.qualityInspection === null) add('R3', 'HOLD', 'date_quality_check', { date: d.date });
    else if (!l.qualityInspection.ok) add('R3', 'BLOCK', 'date_quality_failed', { date: d.date });
  }
  pass('R3');

  if (l.bakedAt !== null) {
    const age = (Date.parse(ctx.dropoffAt) - Date.parse(l.bakedAt)) / 3_600_000;
    const dated = l.packaged === true && d !== null && d.kind !== 'unreadable';
    if (!Number.isFinite(age)) add('R4', 'HOLD', 'missing', { field: 'bakedAt' });
    else if (Date.parse(l.bakedAt) > Date.parse(ctx.now)) add('R4', 'HOLD', 'bake_time_future');
    else if (!dated && age > pack.maxAgeHours) add('R4', 'BLOCK', 'too_old', { hours: Math.floor(age), limit: pack.maxAgeHours });
  }
  pass('R4');

  for (const field of REQUIRED) if (l[field] === null || l[field] === undefined) add('R5', 'HOLD', 'missing', { field });
  if (l.quantity !== null && !(l.quantity > 0)) add('R5', 'HOLD', 'quantity_not_positive');
  for (const w of ctx.openWarnings) if (w.lineId === l.lineId) add('R5', 'HOLD', 'open_warning', { warning: w.code });
  pass('R5');

  for (const s of l.spoilage ?? []) add('R6', 'BLOCK', 'spoilage', { spoilage: s });
  pass('R6');

  if (l.allergens === null || l.allergens === undefined) add('R7', l.allergenCheckExhausted ? 'BLOCK' : 'HOLD', l.allergenCheckExhausted ? 'allergens_still_unknown' : 'allergens_unknown');
  else if (l.itemCode !== null && pack.allowedItems.includes(l.itemCode) && !l.allergens.includes('gluten_wheat')) add('R7', 'HOLD', 'allergens_implausible');
  pass('R7');

  if (l.servedBefore === true) add('R8', 'BLOCK', 'already_served');
  if (l.homeMade === true) add('R8', 'BLOCK', 'home_made');
  pass('R8');

  if (l.packagingDamaged === true) add('R9', 'BLOCK', 'packaging_damaged');
  if (l.leftUnattended === true) add('R9', 'BLOCK', 'left_unattended');
  pass('R9');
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
