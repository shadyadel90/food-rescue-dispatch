import test from 'node:test';
import assert from 'node:assert/strict';
import { goodLine } from './fixtures.ts';
import { evaluateRules, foodType, fromCelsius, ITEM_CODES, packForCountry, listPacks, requiredFacts, toCelsius, type LineFacts, type RuleContext } from '../src/index.ts';

const NOW = '2026-12-23T14:00:00.000Z'; // 16:00 in Cairo
const ctx = (over: Partial<RuleContext> = {}): RuleContext => ({
  now: NOW, timeZone: 'Africa/Cairo', pickupAt: '2026-12-23T15:00:00.000Z', dropoffAt: '2026-12-23T15:40:00.000Z',
  pickupWindowEnd: '2026-12-23T19:00:00.000Z', receiverClosesAt: '2026-12-23T20:00:00.000Z',
  openWarnings: [], receiver: { id: 'r1', nonprofit: true }, confirmedByHuman: true, ...over,
});
const EG = packForCountry('EG');
const run = (l: Partial<LineFacts>, c: Partial<RuleContext> = {}, pack = EG) => evaluateRules([goodLine(l)], pack, ctx(c));
const hit = (r: ReturnType<typeof run>, id: string) => r.results.filter((x) => x.ruleId === id && x.outcome !== 'PASS');

test('a complete safe line is ALLOW', () => assert.equal(run({}).decision, 'ALLOW'));

// One passing case is above. Each row below is a failing or a missing-data case.
const cases: [string, Partial<LineFacts>, Partial<RuleContext>, string, 'HOLD' | 'BLOCK'][] = [
  ['R1 item off the dry list', { itemCode: 'cream_cake' }, {}, 'R1', 'BLOCK'],
  ['R1 item missing', { itemCode: null }, {}, 'R5', 'HOLD'],
  ['R2 cheese filling', { fillings: ['cheese'] }, {}, 'R2', 'BLOCK'],
  ['R2 needs chilling', { needsChilling: true }, {}, 'R2', 'BLOCK'],
  ['R2 filling missing', { fillings: null }, {}, 'R5', 'HOLD'],
  ['R3 printed date passed', { printedDate: { kind: 'unspecified', date: '2026-12-22' } }, {}, 'R3', 'BLOCK'],
  ['R3 label present but unreadable', { printedDate: { kind: 'unreadable', date: null } }, {}, 'R3', 'HOLD'],
  ['R4 loose item over 24 hours', { packaged: false, bakedAt: '2026-12-22T15:30:00.000Z' }, {}, 'R4', 'BLOCK'],
  ['R4 wrapped with no date over 24 hours', { bakedAt: '2026-12-22T15:30:00.000Z' }, {}, 'R4', 'BLOCK'],
  ['R4 bake time in the future', { bakedAt: '2026-12-23T18:00:00.000Z' }, {}, 'R4', 'HOLD'],
  ['R5 bake time missing', { bakedAt: null }, {}, 'R5', 'HOLD'],
  ['R5 quantity missing', { quantity: null }, {}, 'R5', 'HOLD'],
  ['R5 quantity not positive', { quantity: 0 }, {}, 'R5', 'HOLD'],
  ['R5 unit missing', { unit: null }, {}, 'R5', 'HOLD'],
  ['R5 open warning', {}, { openWarnings: [{ id: 'w1', code: 'quantity_conflict', lineId: 'l1' }] }, 'R5', 'HOLD'],
  ['R6 mould reported', { spoilage: ['mould'] }, {}, 'R6', 'BLOCK'],
  ['R6 spoilage not checked', { spoilage: null }, {}, 'R5', 'HOLD'],
  ['R7 allergens unknown', { allergens: null }, {}, 'R7', 'HOLD'],
  ['R7 allergens still unknown after asking', { allergens: null, allergenCheckExhausted: true }, {}, 'R7', 'BLOCK'],
  ['R7 bread said to have no gluten', { allergens: [] }, {}, 'R7', 'HOLD'],
  ['R8 already served', { servedBefore: true }, {}, 'R8', 'BLOCK'],
  ['R8 home made', { homeMade: true }, {}, 'R8', 'BLOCK'],
  ['R8 serving history missing', { servedBefore: null }, {}, 'R5', 'HOLD'],
  ['R9 torn packaging', { packagingDamaged: true }, {}, 'R9', 'BLOCK'],
  ['R9 left unattended', { leftUnattended: true }, {}, 'R9', 'BLOCK'],
  ['R9 unattended state missing', { leftUnattended: null }, {}, 'R5', 'HOLD'],
  ['R10 drop-off after the charity closes', {}, { receiverClosesAt: '2026-12-23T15:30:00.000Z' }, 'R10', 'BLOCK'],
  ['R10 pickup after the donor closes', {}, { pickupWindowEnd: '2026-12-23T14:30:00.000Z' }, 'R10', 'BLOCK'],
  ['R10 no receiver hours', {}, { receiverClosesAt: null }, 'R10', 'HOLD'],
];
for (const [name, line, c, rule, want] of cases) test(name, () => {
  const r = run(line, c);
  assert.equal(r.decision, want);
  assert.ok(hit(r, rule).some((x) => x.outcome === want), JSON.stringify(r.results));
});

test('every pack returns HOLD or BLOCK when any single safety fact is missing', () => {
  const nullable: (keyof LineFacts)[] = ['itemCode', 'quantity', 'unit', 'fillings', 'needsChilling', 'bakedAt', 'allergens', 'packaged', 'packagingDamaged', 'leftUnattended', 'servedBefore', 'homeMade', 'spoilage'];
  for (const pack of listPacks()) for (const k of nullable)
    assert.notEqual(run({ [k]: null }, {}, pack).decision, 'ALLOW', `${pack.id} ${k}`);
});

test('facts no person confirmed can never be ALLOW', () => assert.equal(run({}, { confirmedByHuman: false }).decision, 'HOLD'));
test('no lines is never ALLOW', () => assert.equal(evaluateRules([], EG, ctx()).decision, 'HOLD'));

test('a blocked line does not take the plain line down with it', () => {
  const r = evaluateRules([goodLine({ lineId: 'a', itemCode: 'plain_pate', fillings: ['cheese'], allergens: ['gluten_wheat', 'milk'] }), goodLine({ lineId: 'b', itemCode: 'plain_pate' })], EG, ctx());
  assert.deepEqual(r.lines, [{ lineId: 'a', decision: 'BLOCK' }, { lineId: 'b', decision: 'ALLOW' }]);
  assert.equal(r.decision, 'ALLOW');
});
test('one line on hold keeps the offer on hold', () => {
  const r = evaluateRules([goodLine({ lineId: 'a', bakedAt: null }), goodLine({ lineId: 'b' })], EG, ctx());
  assert.equal(r.decision, 'HOLD');
});

test('date labels: use by blocks everywhere, best before depends on the pack', () => {
  const past = (kind: 'use_by' | 'best_before') => ({ printedDate: { kind, date: '2026-12-22' } } as const);
  for (const p of listPacks()) assert.equal(run(past('use_by'), {}, p).decision, 'BLOCK', p.id);
  assert.equal(run(past('best_before'), {}, EG).decision, 'BLOCK');
  for (const c of ['GB', 'DE', 'US']) assert.equal(run(past('best_before'), {}, packForCountry(c)).decision, 'HOLD', c);
});
test('a recorded quality check settles a passed best before date, and a failed one blocks', () => {
  const GB = packForCountry('GB'); const d = { kind: 'best_before', date: '2026-12-22' } as const;
  assert.equal(run({ printedDate: d, qualityInspection: { by: 'u1', at: NOW, ok: true } }, {}, GB).decision, 'ALLOW');
  assert.equal(run({ printedDate: d, qualityInspection: { by: 'u1', at: NOW, ok: false } }, {}, GB).decision, 'BLOCK');
  assert.equal(run({ printedDate: { ...d, kind: 'use_by' }, qualityInspection: { by: 'u1', at: NOW, ok: true } }, {}, GB).decision, 'BLOCK');
});
test('the printed date is compared in the local day of the drop-off', () => {
  const late = { pickupAt: '2026-12-23T21:50:00.000Z', dropoffAt: '2026-12-23T22:10:00.000Z', pickupWindowEnd: null, receiverClosesAt: '2026-12-23T23:00:00.000Z' };
  const d = { printedDate: { kind: 'use_by', date: '2026-12-23' } } as const; // 00:10 on the 24th in Cairo, still the 23rd in London
  assert.equal(run(d, { ...late, timeZone: 'Africa/Cairo' }).decision, 'BLOCK');
  assert.equal(run(d, { ...late, timeZone: 'Europe/London' }).decision, 'ALLOW');
});
test('US pack holds until the receiver is known to be a nonprofit', () => {
  const US = packForCountry('US');
  assert.equal(run({}, { receiver: { id: 'r', nonprofit: null } }, US).decision, 'HOLD');
  assert.equal(run({}, {}, US).decision, 'ALLOW');
});

test('packs: demo label, sources, and no silent default country', () => {
  for (const p of listPacks()) {
    assert.equal(p.status, 'CONFIGURABLE_DEMO_POLICY');
    assert.match(p.disclaimer, /not legal or food-safety advice/i);
    assert.ok(p.sources.length > 0 && p.unconfirmed.length > 0, p.id);
  }
  assert.equal(packForCountry('FR').id, packForCountry('DE').id);
  assert.notEqual(packForCountry('GB').id, packForCountry('DE').id);
  assert.throws(() => packForCountry('BR'), /no policy pack/i);
});

test('there is no override input: unknown fields change nothing', () => {
  const sneaky = { ...ctx(), override: true, force: 'ALLOW', approvedBy: 'manager' } as RuleContext;
  const r = evaluateRules([{ ...goodLine({ servedBefore: true }), override: true } as LineFacts], EG, sneaky);
  assert.equal(r.decision, 'BLOCK');
  assert.equal(evaluateRules.length, 3);
});

// Every kind of food, one good line each. Drop-off is at 15:40 UTC.
const FOODS = {
  cooked: { itemCode: 'cooked_meal', unit: 'portion', fillings: null, needsChilling: null, packaged: null, bakedAt: '2026-12-23T12:00:00.000Z', storage: 'hot', temperatureC: 68, allergens: [] },
  produce: { itemCode: 'vegetables', unit: 'crate', fillings: null, needsChilling: null, packaged: null, bakedAt: null, servedBefore: null, homeMade: null, allergens: [] },
  cut_produce: { itemCode: 'cut_produce', unit: 'tray', fillings: null, needsChilling: null, packaged: null, bakedAt: null, storage: 'fridge', temperatureC: 4, allergens: [] },
  dairy: { itemCode: 'yogurt', fillings: null, needsChilling: null, bakedAt: null, storage: 'fridge', temperatureC: 4, pasteurised: true, printedDate: { kind: 'use_by', date: '2026-12-26' }, allergens: ['milk'] },
  packaged: { itemCode: 'tinned_food', fillings: null, needsChilling: null, bakedAt: null, servedBefore: null, printedDate: { kind: 'best_before', date: '2028-03-01' }, allergens: [] },
} as const satisfies Record<string, Partial<LineFacts>>;
type Food = keyof typeof FOODS;
const food = (k: Food, over: Partial<LineFacts> = {}, c: Partial<RuleContext> = {}, pack = EG) => run({ ...(FOODS[k] as Partial<LineFacts>), ...over }, c, pack);

test('every kind of food can be allowed, in every pack', () => {
  for (const pack of listPacks()) for (const k of Object.keys(FOODS) as Food[]) { const r = food(k, {}, {}, pack); assert.equal(r.decision, 'ALLOW', `${pack.id} ${k} ${JSON.stringify(r.results.filter((x) => x.outcome !== 'PASS'))}`); }
});
test('every kind of food is held when any fact it needs is missing, in every pack', () => {
  for (const pack of listPacks()) for (const k of Object.keys(FOODS) as Food[]) for (const f of [...requiredFacts({ ...FOODS[k], storage: 'storage' in FOODS[k] ? (FOODS[k] as { storage: 'hot' }).storage : null }), 'allergens'] as const)
  {
      assert.equal(food(k, { [f]: null }, {}, pack).decision, 'HOLD', `${pack.id} ${k} ${f}`);
      assert.notEqual(food(k, { [f]: undefined } as unknown as Partial<LineFacts>, {}, pack).decision, 'ALLOW', `${pack.id} ${k} ${f} left out`); // an app that does not know the field yet
    }
});
test('an item of every known kind has a type, and only "other" has none', () => assert.deepEqual(ITEM_CODES.filter((c) => foodType(c) === null), ['other']));

const byFood: [string, Food, Partial<LineFacts>, Partial<RuleContext>, string, 'HOLD' | 'BLOCK'][] = [
  ['R3 dairy with no date', 'dairy', { printedDate: null }, {}, 'R3', 'HOLD'],
  ['R3 a tin with no date', 'packaged', { printedDate: null }, {}, 'R3', 'HOLD'],
  ['R3 dairy past its use by date', 'dairy', { printedDate: { kind: 'use_by', date: '2026-12-22' } }, {}, 'R3', 'BLOCK'],
  ['R4 cooked three days ago and kept in a fridge', 'cooked', { storage: 'fridge', temperatureC: 4, bakedAt: '2026-12-20T12:00:00.000Z' }, {}, 'R4', 'BLOCK'],
  ['R7 cheese listed with no milk', 'dairy', { allergens: ['nuts'] }, {}, 'R7', 'HOLD'],
  ['R8 cooked at home', 'cooked', { homeMade: true }, {}, 'R8', 'BLOCK'],
  ['R9 a bulging or dented tin', 'packaged', { packagingDamaged: true }, {}, 'R9', 'BLOCK'],
  ['R9 an opened pot of yogurt', 'dairy', { packaged: false }, {}, 'R9', 'BLOCK'],
  ['R12 cooked, on a table for more than two hours', 'cooked', { storage: 'room', temperatureC: null }, {}, 'R12', 'BLOCK'],
  ['R12 cooked and kept hot, but not hot enough', 'cooked', { temperatureC: 52 }, {}, 'R12', 'BLOCK'],
  ['R12 yogurt at room temperature', 'dairy', { storage: 'room', temperatureC: null }, {}, 'R12', 'BLOCK'],
  ['R12 cut fruit in a warm fridge', 'cut_produce', { temperatureC: 11 }, {}, 'R12', 'BLOCK'],
  ['R12 nobody read the thermometer', 'cooked', { temperatureC: null }, {}, 'R12', 'HOLD'],
  ['R12 nobody said where it was kept', 'cooked', { storage: null }, {}, 'R12', 'HOLD'],
  ['R12 more than two hours on the way', 'cooked', {}, { dropoffAt: '2026-12-23T17:10:00.000Z' }, 'R12', 'BLOCK'],
  ['R13 raw milk', 'dairy', { itemCode: 'milk', pasteurised: false }, {}, 'R13', 'BLOCK'],
  ['R13 nobody said whether it was pasteurised', 'dairy', { pasteurised: null }, {}, 'R5', 'HOLD'],
];
for (const [name, k, over, c, rule, want] of byFood) test(name, () => {
  const r = food(k, over, c);
  assert.equal(r.decision, want, JSON.stringify(r.results.filter((x) => x.outcome !== 'PASS')));
  assert.ok(hit(r, rule).some((x) => x.outcome === want));
});
test('cooked food at room temperature is fine for two hours and no longer', () => {
  const at = (bakedAt: string) => food('cooked', { storage: 'room', temperatureC: null, bakedAt }).decision;
  assert.equal(at('2026-12-23T13:41:00.000Z'), 'ALLOW'); assert.equal(at('2026-12-23T13:39:00.000Z'), 'BLOCK');
});
test('the fridge and the hot limit are the ones of each country', () => {
  const cold = (c: string, t: number) => food('dairy', { temperatureC: t }, {}, packForCountry(c)).decision, hot = (c: string, t: number) => food('cooked', { temperatureC: t }, {}, packForCountry(c)).decision;
  assert.deepEqual([cold('GB', 8), cold('EG', 8), cold('DE', 5), cold('US', toCelsius(40, 'F')), cold('US', toCelsius(41, 'F'))], ['ALLOW', 'BLOCK', 'ALLOW', 'ALLOW', 'BLOCK']);
  assert.deepEqual([hot('GB', 61), hot('EG', 61), hot('US', toCelsius(140, 'F')), hot('US', toCelsius(139, 'F'))], ['BLOCK', 'ALLOW', 'ALLOW', 'BLOCK']);
  assert.equal(fromCelsius(4.4, 'F'), 40);
});
test('questions about temperature and milk are not asked of bread', () => {
  const ids = (r: ReturnType<typeof run>) => [...new Set(r.results.map((x) => x.ruleId))].sort();
  assert.ok(!ids(run({})).includes('R12') && !ids(run({})).includes('R13')); assert.ok(!ids(food('produce')).some((x) => ['R2', 'R4', 'R12', 'R13'].includes(x)));
});
test('every number that is not baked goods has a source read on a real day', () => {
  for (const p of listPacks()) { assert.ok(p.sources.filter((x) => /R12/.test(x.supports)).length > 0, p.id); assert.ok(p.sources.some((x) => /R13/.test(x.supports)), p.id); for (const x of p.sources) assert.match(x.checkedOn, /^2026-12-\d\d$/); }
});
