import test from 'node:test';
import assert from 'node:assert/strict';
import { goodLine } from './fixtures.ts';
import { evaluateRules, packForCountry, listPacks, type LineFacts, type RuleContext } from '../src/index.ts';

const NOW = '2026-12-23T14:00:00.000Z'; // 16:00 in Cairo
const ctx = (over: Partial<RuleContext> = {}): RuleContext => ({
  now: NOW, capturedAt: '2026-12-23T13:30:00.000Z', timeZone: 'Africa/Cairo', pickupAt: '2026-12-23T15:00:00.000Z', dropoffAt: '2026-12-23T15:40:00.000Z',
  pickupWindowEnd: '2026-12-23T19:00:00.000Z', receiverClosesAt: '2026-12-23T20:00:00.000Z',
  openWarnings: [], receiver: { id: 'r1', nonprofit: true }, confirmedByHuman: true, ...over,
});
const EG = packForCountry('EG');
const run = (l: Partial<LineFacts>, c: Partial<RuleContext> = {}, pack = EG) => evaluateRules([goodLine(l)], pack, ctx(c));
const hit = (r: ReturnType<typeof run>, id: string) => r.results.filter((x) => x.ruleId === id && x.outcome !== 'PASS');

test('a complete safe line is ALLOW', () => assert.equal(run({}).decision, 'ALLOW'));

// One passing case is above. Each row below is a failing or a missing-data case.
const cases: [string, Partial<LineFacts>, Partial<RuleContext>, string, 'HOLD' | 'BLOCK'][] = [
  ['R1 a food with no official rule here', { itemCode: 'cream_cake' }, {}, 'R1', 'HOLD'],
  ['R1 item missing', { itemCode: null }, {}, 'R5', 'HOLD'],
  ['R1 bread with cheese is prepared food', { fillings: ['cheese'] }, {}, 'R1', 'HOLD'],
  ['R5 bread that needs a fridge needs a temperature', { needsChilling: true }, {}, 'R5', 'HOLD'],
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
  const r = evaluateRules([goodLine({ lineId: 'a', itemCode: 'plain_pate', servedBefore: true }), goodLine({ lineId: 'b', itemCode: 'plain_pate' })], EG, ctx());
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
