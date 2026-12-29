import test from 'node:test';
import assert from 'node:assert/strict';
import { DemoRun, PLACES, SCENARIOS, attackResults, scenario, staged, type PlaceKey } from '../src/engine.ts';
import { FOOD_KINDS } from '@frd/domain';

const start = async (place: PlaceKey, id: string) => { const r = new DemoRun(place); r.load(SCENARIOS[place].find((s) => s.id === id)!); await r.read(); return r; };
const confirmed = async (place: PlaceKey, id: string) => { const r = await start(place, id); r.fillTruthfully(); r.confirm(); return r; };

for (const place of Object.keys(PLACES) as PlaceKey[]) test(`${place}: the first sample runs from message to receipt, with a wrong code on the way`, async () => {
  const r = await confirmed(place, 'good'); assert.equal(r.offer!.status, 'IN_REVIEW', JSON.stringify(r.offer!.ruleReport!.results.filter((x) => x.outcome !== 'PASS')));
  assert.ok(r.act({ type: 'approve' }, 'dispatcher').ok); assert.ok(r.act({ type: 'charityRespond', answer: 'accept_all' }, 'charity').ok); assert.ok(r.claim().ok);
  assert.match(r.code!, /^\d{4}$/); const wrong = r.code === '1234' ? '4321' : '1234';
  const bad = r.handover(wrong, { l1: 12 }, [], false); assert.ok(!bad.ok); assert.equal(bad.error.code, 'wrong_code');
  assert.ok(r.handover(r.code!, { l1: 12 }, [], false).ok); assert.ok(r.act({ type: 'receive', result: 'received' }, 'charity').ok); assert.equal(r.offer!.status, 'RECEIVED');
});
const want: [PlaceKey, string, string][] = [
  ['EG', 'conflict', 'ON_HOLD'], ['EG', 'expired', 'BLOCKED'], ['EG', 'mixed', 'ON_HOLD'], ['EG', 'note', 'ON_HOLD'], ['EG', 'mould', 'ON_HOLD'],
  ['GB', 'best_before', 'ON_HOLD'], ['GB', 'fridge', 'BLOCKED'], ['GB', 'conflict', 'ON_HOLD'], ['GB', 'note', 'BLOCKED'],
  ['DE', 'best_before', 'ON_HOLD'], ['DE', 'expired', 'BLOCKED'], ['DE', 'conflict', 'ON_HOLD'],
  ['US', 'mixed', 'IN_REVIEW'], ['US', 'expired', 'BLOCKED'], ['US', 'note', 'BLOCKED'], ['US', 'correction', 'IN_REVIEW'], ['US', 'unreadable', 'ON_HOLD'],
];
for (const [place, id, status] of want) test(`${place} ${id} ends as ${status}`, async () => { const r = await confirmed(place, id); assert.equal(r.offer!.status, status, JSON.stringify(r.offer!.ruleReport!.results.filter((x) => x.outcome !== 'PASS'))); });
test('every sample is covered above', () => { for (const p of Object.keys(PLACES) as PlaceKey[]) for (const s of SCENARIOS[p]) assert.ok(s.id === 'good' || s.id === 'question' || want.some(([a, b]) => a === p && b === s.id), `${p} ${s.id}`); });
test('a question makes no offer', async () => { const r = await start('GB', 'question'); assert.equal(r.offer, null); assert.equal(r.notAnOffer, true); });
test('the conflict sample is settled by counting, and mould by a dispatcher', async () => {
  const c = await confirmed('EG', 'conflict'); c.form[0]!.quantity = 8; c.confirm(); assert.equal(c.offer!.status, 'IN_REVIEW');
  const m = await confirmed('EG', 'mould'); const w = m.offer!.warnings.find((x) => x.code === 'possible_mould')!;
  assert.ok(m.act({ type: 'resolveWarning', warningId: w.id, finding: 'confirmed' }, 'dispatcher').ok); assert.equal(m.offer!.status, 'BLOCKED');
});
test('a passed best before date needs a recorded quality check', async () => { const r = await confirmed('GB', 'best_before'); r.review(r.offer!.lines.map((l) => ({ ...l, qualityInspection: r.sign(true) }))); assert.equal(r.offer!.status, 'IN_REVIEW'); const s = await confirmed('GB', 'best_before'); s.review(s.offer!.lines.map((l) => ({ ...l, qualityInspection: s.sign(false) }))); assert.equal(s.offer!.status, 'BLOCKED'); });
test('waiting too long turns an allowed offer into a refused approval', async () => { const r = await confirmed('EG', 'good'); r.waitHours(6); const a = r.act({ type: 'approve' }, 'dispatcher'); assert.ok(!a.ok); assert.equal(r.offer!.status, 'BLOCKED'); });
test('faults: repaired, stripped, or left to a person, and never a decision', async () => {
  for (const [fault, code] of [['broken_json', 'repair_answered'], ['smuggled_decision', 'repair_answered'], ['invented_allergens', 'unsupported_removed'], ['always_broken', 'no_answer'], ['timeout', 'no_answer']] as const) {
    const r = new DemoRun('GB'); r.load(SCENARIOS.GB[0]!); r.fault = fault; await r.read(); assert.ok(r.trace!.steps.some((s) => s.code === code), fault); assert.equal(r.offer!.ruleReport, null, fault);
  }
});
test('after a failed reading a person can still type the facts in', async () => { const r = new DemoRun('GB'); r.load(SCENARIOS.GB[0]!); r.fault = 'timeout'; await r.read(); assert.equal(r.form.length, 1); r.fillTruthfully(); r.confirm(); assert.equal(r.offer!.status, 'ON_HOLD'); });
test('every attempt to get past the rules is refused by the real workflow', () => { const a = attackResults(); assert.ok(a.length >= 6); for (const x of a) assert.equal(x.refused, true, x.id); assert.ok(a.every((x) => x.statusAfter === 'BLOCKED' || x.statusAfter === 'ON_HOLD')); });
test('a run survives being saved and put back', async () => { const r = await confirmed('EG', 'good'); r.act({ type: 'approve' }, 'dispatcher'); const b = DemoRun.restore(JSON.parse(JSON.stringify(r.save()))); assert.deepEqual(b.save(), r.save()); assert.ok(b.act({ type: 'charityRespond', answer: 'accept_all' }, 'charity').ok); });
test('the dashboard starts with offers from every city in every kind of state, each made by the real workflow', async () => {
  const b = await staged(); const by = (s: string) => b.filter((r) => r.offer!.status === s).length;
  assert.equal(new Set(b.map((r) => r.offer!.id)).size, b.length);
  for (const s of ['IN_REVIEW', 'ON_HOLD', 'BLOCKED', 'NEEDS_INFO', 'ACCEPTED', 'CLAIMED', 'PICKED_UP', 'RECEIVED']) assert.ok(by(s) > 0, s);
  for (const p of Object.keys(PLACES)) assert.ok(b.some((r) => r.place.key === p), p);
  for (const r of b) if (['OFFERED', 'ACCEPTED', 'CLAIMED', 'PICKED_UP', 'RECEIVED'].includes(r.offer!.status)) { assert.equal(r.offer!.ruleReport!.decision, 'ALLOW'); assert.ok(r.offer!.approval); }
});
test('a saved run keeps its own bakery and number', () => { const r = new DemoRun('GB', 1, 77); assert.notEqual(r.place.donor.en, PLACES.GB.donor.en); r.load(SCENARIOS.GB[0]!); const b = DemoRun.restore(r.save()); assert.equal(b.place.donor.en, r.place.donor.en); assert.equal(b.no, 77); });
test('an override flag on a late approval changes nothing', () => { const o = attackResults().find((x) => x.id === 'override_flag')!; assert.equal(o.code, 'rules_not_allow'); assert.equal(o.statusAfter, 'BLOCKED'); });
test('the food reaches the charity after the drive, once', async () => {
  const r = await confirmed('GB', 'good'); r.act({ type: 'approve' }, 'dispatcher'); r.act({ type: 'charityRespond', answer: 'accept_all' }, 'charity'); r.claim(); r.handover(r.code!, { l1: 30 }, [], false);
  const due = r.arrival; assert.ok(Date.parse(due) > Date.parse(r.now)); r.act({ type: 'receive', result: 'received' }, 'charity'); assert.equal(r.offer!.receipt!.at, due);
});

test('the second code is not the first, a wrong one keeps the clock where it was, and a long drive ends with a refusal', async () => {
  const r = new DemoRun('GB'); r.load(scenario('GB', 'prepared')); await r.read(); r.fillTruthfully(); r.confirm(); r.act({ type: 'approve' }, 'dispatcher'); r.act({ type: 'charityRespond', answer: 'accept_all' }, 'charity'); r.claim(); assert.ok(r.handover(r.code!, { l1: 12 }, [], false).ok);
  assert.match(r.arrivalCode!, /^\d{4}$/); assert.notEqual(r.arrivalCode, r.code); const was = r.now; assert.equal(r.arrive(r.code!).ok, false); assert.equal(r.now, was); r.waitHours(4); assert.ok(r.arrive(r.arrivalCode!).ok); assert.equal(r.offer!.arrival!.report.lines[0]!.decision, 'BLOCK');
  const signed = r.act({ type: 'receive', result: 'received' }, 'charity'); assert.ok(!signed.ok); assert.equal(signed.error.code, 'rules_not_allow'); assert.ok(r.act({ type: 'receive', result: 'rejected' }, 'charity').ok); assert.equal(r.offer!.status, 'REJECTED');
});

const OTHER = FOOD_KINDS.filter((k) => k !== 'dry_bakery');
test('every other kind of food can be offered in every city, and one that no rule clears waits for a review', async () => {
  for (const place of Object.keys(PLACES) as PlaceKey[]) for (const kind of OTHER) {
    const r = new DemoRun(place); r.load(scenario(place, kind)); await r.read(); assert.ok(r.offer, `${place} ${kind}`); assert.equal(r.form.length, 1, `${place} ${kind}`); assert.equal(r.form[0]!.tempC ?? null, null, 'no reader fills in a temperature');
    r.fillTruthfully(); r.confirm();
    if (r.offer.status === 'IN_REVIEW') continue;
    assert.equal(r.offer.status, 'ON_HOLD', `${place} ${kind}`); const open = r.offer.ruleReport!.results.filter((x) => x.outcome !== 'PASS'); assert.ok(open.every((x) => x.reason.startsWith('review_')), JSON.stringify(open));
    const no = new DemoRun(place); no.load(scenario(place, kind)); await no.read(); no.fillTruthfully(); no.confirm(); no.review(no.offer!.lines.map((l) => ({ ...l, review: no.sign(false) }))); assert.equal(no.offer!.status, 'BLOCKED');
    r.review(r.offer.lines.map((l) => ({ ...l, review: r.sign(true) }))); assert.equal(r.offer.status, 'IN_REVIEW'); assert.ok(r.needsColleague, 'whoever reviewed it does not approve it');
  }
});
