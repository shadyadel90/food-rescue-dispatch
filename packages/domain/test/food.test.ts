import test from 'node:test';
import assert from 'node:assert/strict';
import { goodLine } from './fixtures.ts';
import { applyCommand, createOffer, evaluateRules, factsNeeded, ITEM_CODES, KIND_OF, kindOf, listPacks, nextQuestions, packForCountry, reconcile, type Actor, type Command, type CommandContext, type Extraction, type Field, type ItemCode, type LineFacts, type Offer, type RuleContext } from '../src/index.ts';

const NOW = '2026-12-23T14:00:00.000Z';
/** The drive takes 25 minutes. */
const ctx: RuleContext = { now: NOW, capturedAt: '2026-12-23T13:30:00.000Z', timeZone: 'UTC', pickupAt: '2026-12-23T14:45:00.000Z', dropoffAt: '2026-12-23T15:10:00.000Z', pickupWindowEnd: null, receiverClosesAt: '2026-12-23T20:00:00.000Z', openWarnings: [], receiver: { id: 'r', nonprofit: true }, confirmedByHuman: true };
const dated = { printedDate: { kind: 'use_by', date: '2026-12-25' } } as const;
const cold = (tempC: number, more: Partial<LineFacts> = {}): Partial<LineFacts> => ({ keptAs: 'chilled', tempC, tempAt: '2026-12-23T13:50:00.000Z', minutesOut: 0, ...dated, ...more });
const hot = (tempC: number, more: Partial<LineFacts> = {}): Partial<LineFacts> => ({ ...cold(tempC), keptAs: 'hot', printedDate: null, ...more });
const frozen = (tempC: number): Partial<LineFacts> => ({ ...cold(tempC), keptAs: 'frozen' });
const food = (itemCode: ItemCode, l: Partial<LineFacts> = {}) => goodLine({ itemCode, fillings: null, needsChilling: null, allergens: [], ...l });
const check = (country: string, itemCode: ItemCode, l: Partial<LineFacts> = {}, c: Partial<RuleContext> = {}) => evaluateRules([food(itemCode, l)], packForCountry(country), { ...ctx, ...c });
const why = (r: ReturnType<typeof check>) => r.results.filter((x) => x.outcome !== 'PASS').map((x) => x.reason);

const table: [string, string, ItemCode, Partial<LineFacts>, 'ALLOW' | 'HOLD' | 'BLOCK', string[]][] = [
  // Britain: 8°C and 4 hours for chilled food. Everything else that spoils is looked at by a person.
  ['a chilled meal at 8°C', 'GB', 'cooked_meal', cold(8), 'ALLOW', []],
  ['a chilled meal at 8.1°C', 'GB', 'cooked_meal', cold(8.1), 'BLOCK', ['too_warm']],
  ['a chilled meal that is 4 hours out with the drive', 'GB', 'cooked_meal', cold(5, { minutesOut: 215 }), 'BLOCK', ['out_too_long']],
  ['a chilled meal one minute inside that', 'GB', 'cooked_meal', cold(5, { minutesOut: 214 }), 'ALLOW', []],
  ['a chilled meal with no date', 'GB', 'cooked_meal', cold(5, { printedDate: null }), 'HOLD', ['review_no_date']],
  ['sandwiches', 'GB', 'sandwich', cold(4), 'ALLOW', []], ['yoghurt', 'GB', 'dairy', cold(4), 'ALLOW', []], ['cut fruit', 'GB', 'cut_produce', cold(4), 'ALLOW', []],
  ['a hot meal at 70°C', 'GB', 'cooked_meal', hot(70), 'HOLD', ['review_advice']], ['a hot meal at 62°C', 'GB', 'cooked_meal', hot(62), 'BLOCK', ['review_advice', 'too_cool']],
  ['raw meat', 'GB', 'raw_meat', cold(4), 'HOLD', ['review_approval']], ['raw meat at 9°C', 'GB', 'raw_meat', cold(9), 'BLOCK', ['review_approval', 'too_warm']],
  ['eggs', 'GB', 'eggs', { ...cold(15), keptAs: 'room' }, 'HOLD', ['review_trip']],
  ['frozen peas', 'GB', 'frozen_food', frozen(-18), 'HOLD', ['review_trip']], ['frozen peas at -12°C', 'GB', 'frozen_food', frozen(-12), 'BLOCK', ['review_trip', 'too_warm']],
  ['whole vegetables', 'GB', 'vegetables', {}, 'ALLOW', []], ['tins', 'GB', 'packaged_food', dated, 'ALLOW', []],
  ['tins with no date', 'GB', 'packaged_food', {}, 'HOLD', ['review_no_date']], ['open packets', 'GB', 'packaged_food', { ...dated, packaged: false }, 'HOLD', ['review_not_sealed']],
  // The EU: numbers for raw meat and frozen food, none for the trip, and none at all for meals.
  ['a chilled meal', 'DE', 'cooked_meal', cold(4), 'HOLD', ['review_no_rule']], ['milk', 'DE', 'milk', cold(4), 'HOLD', ['review_no_rule']], ['raw fish', 'DE', 'raw_fish', cold(1), 'HOLD', ['review_no_rule']],
  ['raw meat at 7°C', 'DE', 'raw_meat', cold(7), 'HOLD', ['review_trip']], ['poultry at 5°C', 'DE', 'raw_poultry', cold(5), 'BLOCK', ['review_trip', 'too_warm']], ['minced meat at 3°C', 'DE', 'minced_meat', cold(3), 'BLOCK', ['review_trip', 'too_warm']],
  ['whole fruit', 'DE', 'fruit', {}, 'ALLOW', []], ['sealed drinks', 'DE', 'drinks', dated, 'ALLOW', []],
  // The US: 41°F, 135°F, and an hour out.
  ['a chilled meal at 5°C', 'US', 'cooked_meal', cold(5), 'ALLOW', []], ['a chilled meal at 6°C', 'US', 'cooked_meal', cold(6), 'BLOCK', ['too_warm']], ['35 minutes out and a drive of 25', 'US', 'cooked_meal', cold(5, { minutesOut: 35 }), 'BLOCK', ['out_too_long']],
  ['a hot meal at 60°C', 'US', 'cooked_meal', hot(60), 'ALLOW', []], ['a hot meal at 57°C', 'US', 'cooked_meal', hot(57), 'BLOCK', ['too_cool']],
  ['raw poultry', 'US', 'raw_poultry', cold(3), 'ALLOW', []], ['eggs at 7°C', 'US', 'eggs', cold(7), 'ALLOW', []], ['whole fruit', 'US', 'fruit', {}, 'HOLD', ['review_no_rule']], ['frozen food', 'US', 'frozen_food', frozen(-20), 'HOLD', ['review_trip']],
  // Everywhere.
  ['a meal kept at room temperature', 'GB', 'cooked_meal', { ...cold(5), keptAs: 'room' }, 'HOLD', ['review_no_rule', 'not_kept_safe']],
  ['a use by date that has passed', 'GB', 'milk', cold(4, { printedDate: { kind: 'use_by', date: '2026-12-22' } }), 'BLOCK', ['date_passed']],
  ['a reading from the day before', 'GB', 'milk', cold(4, { tempAt: '2026-12-22T13:50:00.000Z' }), 'HOLD', ['temp_reading_old']], ['a reading from the future', 'GB', 'milk', cold(4, { tempAt: '2026-12-23T18:00:00.000Z' }), 'HOLD', ['temp_time_future']],
  ['a meal somebody cooked at home', 'US', 'cooked_meal', hot(70, { homeMade: true }), 'BLOCK', ['home_made']], ['a meal from a buffet', 'US', 'cooked_meal', hot(70, { servedBefore: true }), 'BLOCK', ['already_served']],
  ['food that nobody can name', 'GB', 'other', cold(4), 'HOLD', ['review_no_rule']],
];
for (const [name, country, item, l, want, reasons] of table) test(`${country}, ${name}: ${want}`, () => { const r = check(country, item, l); assert.equal(r.decision, want, JSON.stringify(why(r))); assert.deepEqual(why(r).sort(), [...reasons].sort()); });

const facts = (item: ItemCode): Partial<LineFacts> => (item === 'cooked_meal' ? hot(70) : item === 'frozen_food' ? frozen(-20) : ['produce', 'packaged', 'drinks'].includes(KIND_OF[item]) ? dated : cold(1));
const others = ITEM_CODES.filter((i) => KIND_OF[i] !== 'dry_bakery');
test('in Egypt no other food clears by itself, and a review is always enough to go on', () => {
  for (const i of others) {
    assert.deepEqual(why(check('EG', i, facts(i))), ['review_no_rule'], i);
    assert.equal(check('EG', i, { ...facts(i), review: { by: 'u', at: NOW, ok: true } }).decision, 'ALLOW', i);
    assert.equal(check('EG', i, { ...facts(i), review: { by: 'u', at: NOW, ok: false } }).decision, 'BLOCK', i);
  }
});
test('every item is accepted in every country, and none is stopped only for what it is', () => { for (const p of listPacks()) for (const i of others) assert.notEqual(evaluateRules([food(i, facts(i))], p, ctx).decision, 'BLOCK', `${p.id} ${i}`); });
test('a missing fact holds every kind of food in every country, reviewed or not', () => {
  for (const p of listPacks()) for (const i of others) for (const k of [...factsNeeded(food(i), p), 'allergens'] as const) {
    if (k === 'itemCode') continue;
    assert.equal(evaluateRules([food(i, { ...facts(i), review: { by: 'u', at: NOW, ok: true }, [k]: null })], p, ctx).decision, 'HOLD', `${p.id} ${i} ${k}`);
  }
});
test('a review does not move an official limit', () => {
  const review = { by: 'u', at: NOW, ok: true };
  for (const [c, i, l] of [['GB', 'cooked_meal', cold(9)], ['GB', 'cooked_meal', hot(60)], ['DE', 'raw_poultry', cold(6)], ['US', 'cooked_meal', hot(50)], ['GB', 'frozen_food', frozen(-10)], ['US', 'milk', cold(4, { minutesOut: 50 })]] as const) assert.equal(check(c, i, { ...l, review }).decision, 'BLOCK', `${c} ${i}`);
  assert.equal(check('GB', 'fruit', { spoilage: ['mould'], review }).decision, 'BLOCK');
});
test('bread with a risky filling is prepared food, whatever it is called', () => {
  const p = packForCountry('GB');
  assert.equal(kindOf(goodLine(), p), 'dry_bakery'); assert.equal(kindOf(goodLine({ fillings: ['cheese'] }), p), 'prepared'); assert.equal(kindOf(goodLine({ needsChilling: true }), p), 'prepared');
  assert.equal(evaluateRules([goodLine({ fillings: ['cheese'], allergens: ['gluten_wheat', 'milk'], ...cold(4) })], p, ctx).decision, 'ALLOW');
  assert.equal(evaluateRules([goodLine({ fillings: ['cheese'], allergens: ['gluten_wheat', 'milk'], ...cold(14) })], p, ctx).decision, 'BLOCK');
});
test('every rule names an official page and the day it was read', () => {
  const official = /^https:\/\/(www\.gov\.uk|assets\.publishing\.service\.gov\.uk|www\.legislation\.gov\.uk|eur-lex\.europa\.eu|www\.fda\.gov)\//;
  for (const p of listPacks()) for (const r of p.foods) { assert.match(r.source.url, official); assert.match(r.source.checkedOn, /^\d{4}-\d\d-\d\d$/); assert.ok(r.source.supports.length > 10); assert.ok(r.minC === undefined && r.maxC === undefined ? !r.keptAs : r.keptAs); }
  assert.equal(packForCountry('EG').foods.length, 0);
});

const f = <T>(value: T | null): Field<T> => ({ value, evidence: value === null ? null : 'x', confidence: value === null ? 'none' : 'high' });
test('a reader can say "in the fridge", never a temperature, and the first questions are how it is kept and how cold it is', () => {
  const line = { itemCode: f<ItemCode>('cooked_meal'), quantity: { ...f(20), min: null, max: null, approximate: false, corrected: false }, unit: f<'box'>('box'), fillings: f<never>(null), bakeDay: f<never>(null), bakeHour: f<number>(null), bakeMinute: f<number>(null), allergens: f<never>(null), packaged: f<boolean>(null) };
  const read = (chilled: boolean | null) => reconcile({ intent: 'offer', language: 'en', lines: [{ ...line, keptChilled: f(chilled) }], pickupBeforeHour: f<number>(null), claimedStillInDate: false, suspectedInstructions: [] } as Extraction, [], { capturedAt: NOW, timeZone: 'UTC', countryCode: 'GB' });
  assert.deepEqual([read(true).lines[0]!.keptAs, read(true).lines[0]!.tempC, read(true).lines[0]!.minutesOut], ['chilled', null, null]);
  assert.deepEqual(nextQuestions(read(null)).map((q) => q.field), ['keptAs', 'tempC']); assert.deepEqual(nextQuestions(read(true)).map((q) => q.field), ['tempC', 'bakedAt']);
});

const person = (userId: string, role: 'donor' | 'dispatcher'): Actor => ({ kind: 'human', userId, role });
const cc: CommandContext = { now: NOW, plan: { pickupAt: ctx.pickupAt, dropoffAt: ctx.dropoffAt, receiverClosesAt: ctx.receiverClosesAt }, receiver: ctx.receiver, verifyCode: () => false };
test('the dispatcher who reviews cannot approve, a colleague can, and facts stated again need a new review', () => {
  const run = (o: Offer, c: Command, a: Actor) => applyCommand(o, c, a, cc);
  let o = createOffer({ id: 'o', clientKey: 'k', tenantId: 't', regionId: 'r', countryCode: 'EG', orgPath: 'x', donorId: 'd', receiverId: 'r', timeZone: 'UTC', capturedAt: ctx.capturedAt, pickupWindowEnd: null });
  o = run(o, { type: 'confirmFacts', lines: [food('cooked_meal', hot(70))] }, person('baker', 'donor')).offer; assert.equal(o.status, 'ON_HOLD');
  assert.equal(run(o, { type: 'approve' }, person('one', 'dispatcher')).ok, false);
  o = run(o, { type: 'confirmFacts', lines: o.lines.map((l) => ({ ...l, review: { by: 'one', at: NOW, ok: true } })) }, person('one', 'dispatcher')).offer; assert.equal(o.status, 'IN_REVIEW');
  const self = run(o, { type: 'approve' }, person('one', 'dispatcher')); assert.ok(!self.ok && self.error.code === 'same_person');
  assert.equal(run(o, { type: 'approve' }, person('two', 'dispatcher')).offer.status, 'OFFERED');
  assert.equal(run(o, { type: 'confirmFacts', lines: o.lines.map((l) => ({ ...l, review: null, quantity: 9 })) }, person('baker', 'donor')).offer.status, 'ON_HOLD');
});
test('a "no" in a review stops that food and lets the bread beside it go', () => {
  const r = evaluateRules([food('cooked_meal', { ...hot(70), lineId: 'a', review: { by: 'u', at: NOW, ok: false } }), goodLine({ lineId: 'b' })], packForCountry('EG'), ctx);
  assert.equal(r.decision, 'ALLOW'); assert.deepEqual(r.lines, [{ lineId: 'a', decision: 'BLOCK' }, { lineId: 'b', decision: 'ALLOW' }]);
});
test('meat that a reader takes for a filling raises no doubt about raw chicken, and still does about bread', () => {
  const said = (draft: Partial<LineFacts>, l: LineFacts) => {
    let o = createOffer({ id: 'o', clientKey: 'k', tenantId: 't', regionId: 'r', countryCode: 'US', orgPath: 'x', donorId: 'd', receiverId: 'r', timeZone: 'UTC', capturedAt: ctx.capturedAt, pickupWindowEnd: null });
    o = applyCommand(o, { type: 'recordExtraction', lines: [{ ...l, ...draft }], warnings: [], questions: 0 }, { kind: 'model', provider: 'p', model: 'm' }, cc).offer;
    return applyCommand(o, { type: 'confirmFacts', lines: [l] }, person('baker', 'donor'), cc).offer.warnings.map((w) => w.params['field']);
  };
  assert.deepEqual(said({ fillings: ['meat'], needsChilling: true }, food('raw_poultry', cold(3))), []); assert.deepEqual(said({ fillings: ['meat'], needsChilling: true }, food('cooked_meal', hot(70))), []);
  assert.deepEqual(said({ fillings: ['meat'], needsChilling: true }, goodLine()), ['fillings']); assert.deepEqual(said({ needsChilling: true }, goodLine()), ['needsChilling']); assert.deepEqual(said({}, goodLine({ itemCode: 'loaf' })), []);
});
