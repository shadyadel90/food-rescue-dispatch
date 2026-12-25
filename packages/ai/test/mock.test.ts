import test from 'node:test';
import assert from 'node:assert/strict';
import { parseOffline } from '../src/index.ts';
const p = (message: string, photos: never[] = []) => parseOffline({ message, photos, locale: 'x' });
const v = (m: string) => { const e = p(m); const l = e.lines[0]!; return { n: e.lines.length, item: l?.itemCode.value, q: l?.quantity.value, unit: l?.unit.value, fill: l?.fillings.value, day: l?.bakeDay.value, h: l?.bakeHour.value, wrapped: l?.packaged.value, before: e.pickupBeforeHour.value }; };
test('Egyptian Arabic offer', () => assert.deepEqual(v('عندي حوالي أربعين رغيف فينو سادة، طالعين من الفرن النهارده الساعة ستة الصبح ومتغلفين. تعالوا قبل تسعة بالليل'), { n: 1, item: 'fino_roll', q: 40, unit: 'piece', fill: [], day: 'today', h: 6, wrapped: true, before: 21 }));
test('English offer', () => assert.deepEqual(v('We have about 30 plain sourdough loaves, baked at 6 this morning, wrapped. Please collect before 8pm'), { n: 1, item: 'loaf', q: 30, unit: 'piece', fill: [], day: 'today', h: 6, wrapped: true, before: 20 }));
test('a correction replaces the first number', () => { const q = p('عندي خمسين كرواسون سادة، لأ استنى، خمسة وتلاتين، بعنا خمستاشر').lines[0]!.quantity; assert.equal(q.value, 35); assert.equal(q.corrected, true); assert.match(q.evidence!, /استن/); });
test('a range stays a range', () => { const l = p('فاضل كام شوال عيش بلدي، ييجوا تلاتين أربعين كده، مش فاكر بالظبط').lines[0]!; assert.deepEqual([l.quantity.value, l.quantity.min, l.quantity.max, l.unit.value], [null, 30, 40, 'sack']); });
test('two trays, one cheese and one plain, become two lines', () => { const e = p('عندي two trays باتيه، واحدة جبنة وواحدة سادة'); assert.deepEqual(e.lines.map((l) => [l.quantity.value, l.fillings.value]), [[1, ['cheese']], [1, []]]); });
test('two different items become two lines with their own counts', () => assert.deepEqual(p('20 plain bagels and 12 plain croissants, all baked at 5am today').lines.map((l) => [l.itemCode.value, l.quantity.value, l.bakeHour.value]), [['bagel', 20, 5], ['plain_croissant', 12, 5]]));
test('a question is not an offer', () => assert.equal(p('هو انتوا فاتحين النهارده؟').intent, 'not_offer'));
test('unstated facts stay empty', () => { const l = p('عندي فينو').lines[0]!; for (const k of ['quantity', 'fillings', 'bakeDay', 'bakeHour', 'allergens', 'packaged'] as const) assert.equal(l[k].value, null, k); });
test('sesame bagels do not count as a full allergen list', () => assert.equal(p('10 sesame bagels').lines[0]!.allergens.value, null));
test('"bagels" is not read as bags', () => { assert.equal(p('36 plain bagels, baked this morning at 5:30, wrapped').lines[0]!.unit.value, 'piece'); assert.equal(p('4 bags of plain rolls').lines[0]!.unit.value, 'bag'); });
test('an uncertain count stays empty rather than picking one of the numbers', () => {
  assert.equal(p('maybe twelve maybe fifteen plain rolls, not sure').lines[0]!.quantity.value, null);
  assert.equal(p('I think there are leftover loaves, not sure how many').lines[0]!.quantity.value, null);
});
test('between two counts is a range, not a guessed total', () => {
  const l = p('between 10 and 14 plain sourdough loaves, I cannot say exactly').lines[0]!;
  assert.deepEqual([l.quantity.value, l.quantity.min, l.quantity.max], [null, 10, 14]);
});
test('a hedge such as or two is not a definite quantity', () => {
  assert.equal(p('a box or two of plain biscuits out back').lines[0]!.quantity.value, null);
});
test('two names for the same kind of item do not invent one total', () => {
  const l = p('4 cream cakes and a few eclairs from the fridge').lines[0]!;
  assert.equal(l.itemCode.value, 'cream_cake');
  assert.equal(l.quantity.value, null);
});
test('a stray digit after the item is not the quantity', () => {
  assert.equal(p('20 plain loaves baked at 6am today, wrapped. note 1').lines[0]!.quantity.value, 20);
});
test('two counts sitting with the same item stay empty', () => {
  assert.equal(p('18 22 plain rolls baked today').lines[0]!.quantity.value, null);
});

const k = (m: string, locale = 'en-GB') => { const l = parseOffline({ message: m, photos: [], locale }).lines[0]!; return { item: l.itemCode.value, q: l.quantity.value, unit: l.unit.value, kept: l.storage.value, deg: l.temperatureC.value, safe: l.pasteurised.value }; };
test('cooked food: where it was kept and how hot, and the degrees are never the count', () => assert.deepEqual(k('25 portions of chicken and rice, cooked at noon today, kept hot at 68°C'), { item: 'rice_dish', q: 25, unit: 'portion', kept: 'hot', deg: 68, safe: null }));
test('a US thermometer is read in Fahrenheit', () => assert.deepEqual(k('30 cartons of pasteurized milk in the fridge at 38 degrees', 'en-US'), { item: 'milk', q: 30, unit: 'piece', kept: 'fridge', deg: 3.3, safe: true }));
test('out of the fridge is not in the fridge', () => assert.equal(k('عندي ٢٠ وجبة محشي بره التلاجة من الصبح').kept, 'room'));
test('unpasteurised is not pasteurised, and plain milk says neither', () => { assert.equal(k('10 bottles of unpasteurised milk').safe, false); assert.equal(k('10 bottles of milk').safe, null); });
test('milk in a list of allergens is not a second offer', () => { const e = p('20 plain croissants, contains wheat, milk and egg'); assert.equal(e.lines.length, 1); assert.deepEqual(e.lines[0]!.allergens.value, ['gluten_wheat', 'milk', 'egg']); });
test('bread and tins in one message are two lines', () => assert.deepEqual(p('20 plain loaves and 12 tins of soup').lines.map((l) => l.itemCode.value), ['loaf', 'tinned_food']));
test('degrees in Arabic words are read too', () => { const r = k('عندي أربعين وجبة كشري محفوظين في السخان على ٧٠ درجة', 'ar-EG'); assert.deepEqual([r.q, r.deg, r.kept], [40, 70, 'hot']); });
