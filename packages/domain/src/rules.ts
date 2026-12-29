import type { FoodRule, PolicyPack } from './packs/index.ts';
import { localParts } from './time.ts';
import { KIND_OF, type Decision, type FoodKind, type LineFacts, type OpenWarning } from './types.ts';

/*
 * The only place that decides ALLOW, HOLD or BLOCK.
 * Pure: no clock, no network, no model text, and no parameter that skips or softens a rule.
 */
export type RuleId = 'R1' | 'R2' | 'R3' | 'R4' | 'R5' | 'R6' | 'R7' | 'R8' | 'R9' | 'R10' | 'J1';
export type ReasonCode =
  | 'ok' | 'item_not_allowed' | 'filling_not_allowed' | 'needs_chilling' | 'date_passed' | 'date_quality_check' | 'date_quality_failed' | 'date_unreadable'
  | 'too_old' | 'bake_time_future' | 'missing' | 'quantity_not_positive' | 'open_warning' | 'not_confirmed' | 'no_lines' | 'spoilage'
  | 'allergens_unknown' | 'allergens_still_unknown' | 'allergens_implausible' | 'already_served' | 'home_made' | 'packaging_damaged' | 'left_unattended'
  | 'too_warm' | 'too_cool' | 'out_too_long' | 'not_kept_safe' | 'temp_time_future' | 'temp_reading_old'
  | 'review_no_rule' | 'review_trip' | 'review_advice' | 'review_approval' | 'review_no_date' | 'review_not_sealed' | 'review_failed'
  | 'no_destination' | 'dropoff_too_late' | 'dropoff_too_early' | 'pickup_too_late' | 'receiver_hours_unknown' | 'nonprofit_unknown';

export interface RuleResult { ruleId: RuleId; lineId: string | null; outcome: Decision | 'PASS'; reason: ReasonCode; params: Record<string, string | number> }
export interface RuleContext {
  now: string;
  capturedAt: string;
  timeZone: string;
  pickupAt: string;
  dropoffAt: string;
  pickupWindowEnd: string | null;
  /** Left out or empty where the receiver is open from the start of the day. */
  receiverOpensAt?: string | null;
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
const REQUIRED = ['itemCode', 'quantity', 'unit', 'packaged', 'packagingDamaged', 'leftUnattended', 'servedBefore', 'homeMade', 'spoilage'] as const satisfies readonly (keyof LineFacts)[];
const BREAD = ['fillings', 'needsChilling', 'bakedAt'] as const satisfies readonly (keyof LineFacts)[];
const HELD = ['keptAs', 'tempC', 'tempAt', 'minutesOut'] as const satisfies readonly (keyof LineFacts)[];
/** Food that spoils unless it is kept cold, frozen or hot. "Other" is in, because nobody knows what it is. */
const PERISHABLE: readonly FoodKind[] = ['prepared', 'dairy_eggs', 'meat_fish', 'frozen', 'other'];
const DATED: readonly FoodKind[] = ['prepared', 'dairy_eggs', 'meat_fish', 'packaged', 'drinks', 'frozen'];
const REVIEW = { trip_not_covered: 'review_trip', advised_against: 'review_advice', approval_may_be_needed: 'review_approval' } as const;

/** Bread with a risky filling, or bread that needs a fridge, is prepared food, whatever it is called. */
export function kindOf(l: Pick<LineFacts, 'itemCode' | 'fillings' | 'needsChilling'>, pack: PolicyPack): FoodKind | null {
  if (l.itemCode === null) return null;
  const kind = KIND_OF[l.itemCode];
  return kind === 'dry_bakery' && (l.needsChilling === true || (l.fillings ?? []).some((f) => pack.riskyFillings.includes(f))) ? 'prepared' : kind;
}
/** Which facts a person has to state for this food. A screen asks for these and no others. */
export function factsNeeded(l: Pick<LineFacts, 'itemCode' | 'fillings' | 'needsChilling'>, pack: PolicyPack): readonly (keyof LineFacts)[] {
  const kind = kindOf(l, pack);
  if (kind === null || kind === 'dry_bakery') return [...REQUIRED, ...BREAD];
  return [...REQUIRED, ...(PERISHABLE.includes(kind) ? HELD : []), ...(kind === 'prepared' ? (['bakedAt'] as const) : [])];
}
/** The official rule for this food as it is kept, if the pack has one. */
export function foodRule(l: LineFacts, pack: PolicyPack): FoodRule | null {
  const kind = kindOf(l, pack);
  if (kind === null || kind === 'dry_bakery') return null;
  const item = KIND_OF[l.itemCode!] === 'dry_bakery' ? 'filled_pastry' : l.itemCode!;
  return pack.foods.find((r) => r.items.includes(item) && (!r.keptAs || (!!l.keptAs && r.keptAs.includes(l.keptAs)))) ?? null;
}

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

/** What the rules say about each line when the food is at the door. It carries its own clock, because the plan of the drive no longer counts. */
export interface ArrivalReport { arrivedAt: string; pickedUpAt: string; lines: { lineId: string; decision: 'ALLOW' | 'BLOCK' }[]; /** Only what stops a line. */ results: RuleResult[]; packId: string; packVersion: string }
/**
 * Runs the limits that time can break once more, with the real minutes on the way in place of the planned ones.
 * Nobody measures again, and the closing time is left out, because somebody opened the door. Food without an official time gets no invented one.
 * There is no HOLD here: nobody can settle a doubt at the door, so what would wait is refused.
 */
export function arrivalReport(lines: readonly LineFacts[], pack: PolicyPack, trip: { pickedUpAt: string; arrivedAt: string; timeZone: string }): ArrivalReport {
  const results: RuleResult[] = [], arrived = Date.parse(trip.arrivedAt), way = Math.ceil((arrived - Date.parse(trip.pickedUpAt)) / 60_000);
  if (!(way >= 0)) throw new Error('Food cannot arrive before it was picked up');
  const perLine = lines.map((l) => {
    const stops: RuleResult[] = [], add = (ruleId: RuleId, reason: ReasonCode, params: RuleResult['params']) => stops.push({ ruleId, lineId: l.lineId, outcome: 'BLOCK', reason, params });
    const kind = kindOf(l, pack), max = foodRule(l, pack)?.maxMinutesOut, d = l.printedDate;
    if (max !== undefined) { const all = (l.minutesOut ?? max) + way; if (!(all < max)) add('R2', 'out_too_long', { minutes: all, limit: max }); }
    if (d?.date && d.date < localParts(trip.arrivedAt, trip.timeZone).date && (pack.passedDate[d.kind as Exclude<typeof d.kind, 'unreadable'>] === 'BLOCK' || l.qualityInspection?.ok !== true)) add('R3', 'date_passed', { date: d.date });
    if ((kind === null || kind === 'dry_bakery') && !(l.packaged === true && d?.date)) {
      const age = l.bakedAt === null ? NaN : (arrived - Date.parse(l.bakedAt)) / 3_600_000;
      if (!(age <= pack.maxAgeHours)) add('R4', 'too_old', { hours: Number.isFinite(age) ? Math.floor(age) : pack.maxAgeHours, limit: pack.maxAgeHours });
    }
    results.push(...stops);
    return { lineId: l.lineId, decision: stops.length > 0 ? 'BLOCK' as const : 'ALLOW' as const };
  });
  return { arrivedAt: trip.arrivedAt, pickedUpAt: trip.pickedUpAt, lines: perLine, results, packId: pack.id, packVersion: pack.version };
}

function evaluateLine(l: LineFacts, pack: PolicyPack, ctx: RuleContext): RuleResult[] {
  const out: RuleResult[] = [];
  const add = (ruleId: RuleId, outcome: RuleResult['outcome'], reason: ReasonCode, params: RuleResult['params'] = {}) => out.push({ ruleId, lineId: l.lineId, outcome, reason, params });
  const pass = (ruleId: RuleId) => { if (!out.some((r) => r.ruleId === ruleId)) add(ruleId, 'PASS', 'ok'); };

  const kind = kindOf(l, pack), rule = foodRule(l, pack), perishable = kind !== null && PERISHABLE.includes(kind);

  // R1. An official rule clears this food, or a dispatcher has looked at it. The bakery kind has its own limit in R4.
  if (kind !== null && kind !== 'dry_bakery') {
    const why: ReasonCode[] = [];
    if (!rule) why.push('review_no_rule'); else if (rule.review) why.push(REVIEW[rule.review]);
    if (DATED.includes(kind) && l.keptAs !== 'hot' && l.printedDate === null) why.push('review_no_date');
    if ((kind === 'packaged' || kind === 'drinks') && l.packaged === false) why.push('review_not_sealed');
    if (l.review?.ok === false) add('R1', 'BLOCK', 'review_failed');
    else if (l.review?.ok !== true) for (const reason of why) add('R1', 'HOLD', reason, { item: l.itemCode! });
  }
  pass('R1');

  // R2. A review never reaches this part, so nobody can wave through food that is past an official limit.
  if (perishable) {
    const t = l.tempC, out = l.minutesOut;
    if (l.keptAs === 'room' && !rule?.keptAs?.includes('room')) add('R2', 'HOLD', 'not_kept_safe');
    if (typeof t === 'number') {
      if (rule?.maxC !== undefined && t > rule.maxC) add('R2', 'BLOCK', 'too_warm', { temp: t, limit: rule.maxC });
      if (rule?.minC !== undefined && t < rule.minC) add('R2', 'BLOCK', 'too_cool', { temp: t, limit: rule.minC });
    }
    if (typeof out === 'number' && rule?.maxMinutesOut !== undefined) {
      // Nobody can check a fridge on a bicycle, so the drive counts as time out.
      const all = out + Math.ceil((Date.parse(ctx.dropoffAt) - Date.parse(ctx.pickupAt)) / 60_000);
      if (!(all < rule.maxMinutesOut)) add('R2', 'BLOCK', 'out_too_long', { minutes: all, limit: rule.maxMinutesOut });
    }
    if (l.tempAt) {
      if (Date.parse(l.tempAt) > Date.parse(ctx.now)) add('R2', 'HOLD', 'temp_time_future');
      else if (!(localParts(l.tempAt, ctx.timeZone).date >= localParts(ctx.capturedAt, ctx.timeZone).date)) add('R2', 'HOLD', 'temp_reading_old');
    }
  }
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
    else if ((kind === null || kind === 'dry_bakery') && !dated && age > pack.maxAgeHours) add('R4', 'BLOCK', 'too_old', { hours: Math.floor(age), limit: pack.maxAgeHours });
  }
  pass('R4');

  for (const field of factsNeeded(l, pack)) if (l[field] === null || l[field] === undefined) add('R5', 'HOLD', 'missing', { field });
  if (l.quantity !== null && !(l.quantity > 0)) add('R5', 'HOLD', 'quantity_not_positive');
  for (const w of ctx.openWarnings) if (w.lineId === l.lineId) add('R5', 'HOLD', 'open_warning', { warning: w.code });
  pass('R5');

  for (const s of l.spoilage ?? []) add('R6', 'BLOCK', 'spoilage', { spoilage: s });
  pass('R6');

  if (l.allergens === null || l.allergens === undefined) add('R7', l.allergenCheckExhausted ? 'BLOCK' : 'HOLD', l.allergenCheckExhausted ? 'allergens_still_unknown' : 'allergens_unknown');
  else if (l.itemCode !== null && KIND_OF[l.itemCode] === 'dry_bakery' && !l.allergens.includes('gluten_wheat')) add('R7', 'HOLD', 'allergens_implausible');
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

  if (ctx.receiver === null) add('R10', 'HOLD', 'no_destination');
  else if (ctx.receiverClosesAt === null) add('R10', 'HOLD', 'receiver_hours_unknown');
  else if (Date.parse(ctx.dropoffAt) > Date.parse(ctx.receiverClosesAt)) add('R10', 'BLOCK', 'dropoff_too_late');
  else if (ctx.receiverOpensAt && Date.parse(ctx.dropoffAt) < Date.parse(ctx.receiverOpensAt)) add('R10', 'HOLD', 'dropoff_too_early');
  if (ctx.pickupWindowEnd !== null && Date.parse(ctx.pickupAt) > Date.parse(ctx.pickupWindowEnd)) add('R10', 'BLOCK', 'pickup_too_late');
  if (!out.some((r) => r.ruleId === 'R10')) add('R10', 'PASS', 'ok');

  if (pack.requireNonprofitReceiver) add('J1', ctx.receiver?.nonprofit === true ? 'PASS' : 'HOLD', ctx.receiver?.nonprofit === true ? 'ok' : 'nonprofit_unknown');
  return out;
}
