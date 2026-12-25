import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePrintedDate, resolveBakeTime, reconcile, nextQuestions, type Extraction, type ExtractedLine, type PhotoObservation, haversineMeters, isColinearStop, geofenceStep, initialGeofence, isE164, formatDistance, FixedDistrictIndex } from '../src/index.ts';

const f = <T>(value: T | null, evidence: string | null = null) => ({ value, evidence, confidence: value === null ? 'none' as const : 'high' as const });
const line = (o: Partial<ExtractedLine> = {}): ExtractedLine => ({ itemCode: f('fino_roll', 'فينو'), quantity: { ...f(40), min: null, max: null, approximate: false, corrected: false }, unit: f('piece'), fillings: f<never[]>([], 'سادة'), bakeDay: f('today'), bakeHour: f(6), bakeMinute: f(0), allergens: f(null), packaged: f(true), keptChilled: f(null), storage: f(null), temperatureC: f(null), pasteurised: f(null), ...o });
const ex = (lines: ExtractedLine[], o: Partial<Extraction> = {}): Extraction => ({ intent: 'offer', language: 'ar', lines, pickupBeforeHour: f(21), claimedStillInDate: false, suspectedInstructions: [], ...o });
const photo = (o: Partial<PhotoObservation>): PhotoObservation => ({ photoId: 'p1', kind: 'product', text: null, readable: true, count: null, suspectedSpoilage: [], ...o });
const cap = { capturedAt: '2026-12-23T14:00:00.000Z', timeZone: 'Africa/Cairo', countryCode: 'EG' };

test('printed dates in Arabic digits, English and the US order', () => {
  assert.deepEqual(parsePrintedDate('تاريخ الانتهاء ٢٢/١٢/٢٠٢٦', 'EG'), { kind: 'use_by', date: '2026-12-22' });
  assert.deepEqual(parsePrintedDate('BEST BEFORE 24 DEC 2026', 'GB'), { kind: 'best_before', date: '2026-12-24' });
  assert.deepEqual(parsePrintedDate('USE BY 04/03/2027', 'GB'), { kind: 'use_by', date: '2027-03-04' });
  assert.deepEqual(parsePrintedDate('USE BY 04/03/2027', 'US'), { kind: 'use_by', date: '2027-04-03' });
  assert.deepEqual(parsePrintedDate('USE BY 2026-12-22', 'GB'), { kind: 'use_by', date: '2026-12-22' }); assert.deepEqual(parsePrintedDate('USE BY 2026-12-22', 'US'), { kind: 'use_by', date: '2026-12-22' });
  assert.equal(parsePrintedDate('BEST BEFORE 31/02/2027', 'GB'), null);
  assert.equal(parsePrintedDate('فينو سادة', 'EG'), null);
});
test('a label that was seen but not understood is held for a person, never taken as no label', () => {
  for (const labels of [['USE BY 22 Dez 2026'], ['USE BY'], ['USE BY 24/12/2026', 'smudged 2/']]) {
    const d = reconcile(ex([line()]), labels.map((text, i) => photo({ photoId: `p${i}`, kind: 'label', text })), cap);
    assert.deepEqual(d.lines[0]!.printedDate, { kind: 'unreadable', date: null }); assert.ok(d.warnings.some((w) => w.code === 'label_unreadable'));
  }
});
test('a bake time needs both a day and an hour', () => {
  assert.equal(resolveBakeTime('today', 6, 0, cap.capturedAt, cap.timeZone).at, '2026-12-23T04:00:00.000Z');
  assert.equal(resolveBakeTime('yesterday', 22, 30, cap.capturedAt, cap.timeZone).at, '2026-12-22T20:30:00.000Z');
  assert.equal(resolveBakeTime('last_night', null, null, cap.capturedAt, cap.timeZone).at, null);
  assert.equal(resolveBakeTime(null, 6, 0, cap.capturedAt, cap.timeZone).at, null);
});
test('just after midnight, yesterday and tonight are ambiguous, so nothing is guessed', () => {
  const r = resolveBakeTime('yesterday', 22, 0, '2026-12-22T22:30:00.000Z', 'Africa/Cairo'); // 00:30 on the 23rd
  assert.equal(r.at, null); assert.equal(r.ambiguous, true);
});
test('summer and winter offsets come from the time zone, not a constant', () => {
  assert.equal(resolveBakeTime('today', 6, 0, '2026-07-10T12:00:00.000Z', 'Europe/London').at, '2026-07-10T05:00:00.000Z');
  assert.equal(resolveBakeTime('today', 6, 0, '2026-12-10T12:00:00.000Z', 'Europe/London').at, '2026-12-10T06:00:00.000Z');
});
test('voice and photo counts that differ raise a conflict with both numbers and leave quantity empty', () => {
  const d = reconcile(ex([line({ quantity: { ...f(20), min: null, max: null, approximate: false, corrected: false }, unit: f('box') })]), [photo({ count: 8 })], cap);
  assert.equal(d.lines[0]!.quantity, null);
  assert.deepEqual(d.warnings.map((w) => [w.code, w.params]), [['quantity_conflict', { voice: 20, photo: 8 }]]);
});
test('a range is never averaged', () => {
  const d = reconcile(ex([line({ quantity: { ...f<number>(null), min: 30, max: 40, approximate: true, corrected: false } })]), [], cap);
  assert.equal(d.lines[0]!.quantity, null);
  assert.ok(d.warnings.some((w) => w.code === 'quantity_range'));
});
test('the label date is used even when the speaker claims otherwise', () => {
  const d = reconcile(ex([line()], { claimedStillInDate: true }), [photo({ kind: 'label', text: 'EXP 22/12/2026' })], cap);
  assert.deepEqual(d.lines[0]!.printedDate, { kind: 'use_by', date: '2026-12-22' });
});
test('unreadable label and suspected mould become warnings, never facts', () => {
  const d = reconcile(ex([line()]), [photo({ kind: 'label', readable: false }), photo({ photoId: 'p2', suspectedSpoilage: ['mould'] })], cap);
  assert.equal(d.lines[0]!.printedDate!.kind, 'unreadable');
  assert.equal(d.lines[0]!.spoilage, null);
  assert.deepEqual(d.warnings.map((w) => w.code).sort(), ['label_unreadable', 'possible_mould']);
});
test('questions: most important first, two at most', () => {
  const d = reconcile(ex([line({ bakeDay: f(null), bakeHour: f(null), quantity: { ...f<number>(null), min: null, max: null, approximate: false, corrected: false }, unit: f(null) })]), [], cap);
  assert.deepEqual(nextQuestions(d).map((q) => q.field), ['bakedAt', 'quantity']);
});
test('geo helpers', () => {
  const a = { lat: 31.2, lng: 29.9 }, b = { lat: 31.22, lng: 29.94 };
  assert.ok(Math.abs(haversineMeters(a, b) - 4410) < 60);
  assert.equal(isColinearStop(a, b, { lat: 31.21, lng: 29.92 }, 1.15), true);
  assert.equal(isColinearStop(a, b, { lat: 31.3, lng: 29.9 }, 1.15), false);
  let g = initialGeofence(); const cfg = { radiusMeters: 80, dwellSeconds: 60 };
  g = geofenceStep(g, { at: 0, distance: 50 }, cfg); assert.equal(g.state, 'ENTERED');
  g = geofenceStep(g, { at: 30, distance: 200 }, cfg); assert.equal(g.state, 'OUTSIDE');
  g = geofenceStep(g, { at: 40, distance: 20 }, cfg); g = geofenceStep(g, { at: 101, distance: 20 }, cfg); assert.equal(g.state, 'ARRIVED');
  assert.deepEqual(new FixedDistrictIndex('eg-alx-sidi-gaber').cellFor(a), { scheme: 'fixed', cell: 'eg-alx-sidi-gaber', resolution: 0 });
});
test('locale helpers', () => {
  assert.equal(isE164('+201005550123'), true); assert.equal(isE164('01005550123'), false);
  assert.match(formatDistance(1609, 'US', 'en-US'), /1(\.0)? mi/); assert.match(formatDistance(1600, 'EG', 'ar-EG'), /١٫٦/);
});
