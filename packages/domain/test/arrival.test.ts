import test from 'node:test';
import assert from 'node:assert/strict';
import { applyCommand, arrivalReport, createOffer, isMine, packForCountry, zonedToUtc, type Actor, type Command, type CommandContext, type LineFacts, type Offer, type Role } from '../src/index.ts';
import { goodLine } from './fixtures.ts';

const at = (hhmm: string) => `2026-12-23T${hhmm}:00.000Z`, PICK = at('15:00');
const human = (role: Role, userId = `u-${role}`): Actor => ({ kind: 'human', userId, role });
const cold = (over: Partial<LineFacts> = {}): LineFacts => goodLine({ lineId: 'l2', itemCode: 'sandwich', fillings: ['cheese'], needsChilling: true, keptAs: 'chilled', tempC: 4, tempAt: at('13:40'), minutesOut: 0, printedDate: { kind: 'use_by', date: '2026-12-24' }, ...over });
const soup = (over: Partial<LineFacts> = {}) => cold({ itemCode: 'cooked_meal', fillings: [], ...over });
const judged = (country: string, l: LineFacts, arrivedAt: string, pickedUpAt = PICK, timeZone = 'Europe/London') => { const r = arrivalReport([l], packForCountry(country), { pickedUpAt, arrivedAt, timeZone }); return r.lines[0]!.decision === 'ALLOW' ? 'ok' : r.results[0]!.reason; };
const after = (minutes: number, from = PICK) => new Date(Date.parse(from) + minutes * 60_000).toISOString();

test('the minute on the way is the minute that counts: 59 pass in the US and 60 do not, 239 and 240 in the UK', () => {
  assert.equal(judged('US', cold(), after(59)), 'ok'); assert.equal(judged('US', cold(), after(60)), 'out_too_long'); assert.equal(judged('US', cold(), after(59.01)), 'out_too_long', 'a started minute counts');
  assert.equal(judged('US', cold({ minutesOut: 30 }), after(29)), 'ok'); assert.equal(judged('US', cold({ minutesOut: 30 }), after(31)), 'out_too_long', 'the minutes before the pickup are part of it');
  assert.equal(judged('GB', soup(), after(239)), 'ok'); assert.equal(judged('GB', soup(), after(240)), 'out_too_long');
  assert.equal(judged('US', cold({ minutesOut: null }), after(1)), 'out_too_long', 'a number that is not there helps nobody');
});
test('food without an official time gets no invented one, and an old review saves nothing from an official one', () => {
  const ok = { by: 'd', at: at('14:00'), ok: true };
  assert.equal(judged('EG', soup({ review: ok }), after(600)), 'ok'); assert.equal(judged('US', goodLine({ itemCode: 'fruit', review: ok }), after(600)), 'ok');
  assert.equal(judged('US', cold({ review: ok }), after(61)), 'out_too_long');
});
test('loose bread and printed dates are judged on the day and hour of arrival', () => {
  const loose = goodLine({ packaged: false, bakedAt: '2026-12-22T16:00:00.000Z' });
  assert.equal(judged('GB', loose, after(60)), 'ok'); assert.equal(judged('GB', loose, after(61)), 'too_old');
  const dated = (kind: 'use_by' | 'best_before', over: Partial<LineFacts> = {}) => goodLine({ printedDate: { kind, date: '2026-12-23' }, ...over }), night = at('23:50');
  assert.equal(judged('GB', dated('use_by'), at('23:59'), night), 'ok'); assert.equal(judged('GB', dated('use_by'), after(10, night), night), 'date_passed');
  assert.equal(judged('GB', dated('best_before'), after(10, night), night), 'date_passed', 'nobody can settle it at the door'); assert.equal(judged('GB', dated('best_before', { qualityInspection: { by: 'd', at: at('14:00'), ok: true } }), after(10, night), night), 'ok');
  assert.equal(judged('EG', dated('best_before', { qualityInspection: { by: 'd', at: at('14:00'), ok: true } }), after(10, night), night, 'UTC'), 'date_passed', 'the pack that blocks it goes on blocking it');
});
test('a clock change adds no hour and loses none', () => {
  // In London 25 October 2026 has the hour from one to two twice, and 29 March 2026 has none.
  const before = '2026-10-25T00:30:00.000Z', l = soup({ printedDate: { kind: 'use_by', date: '2026-10-26' }, tempAt: before });
  assert.equal(judged('GB', l, after(239, before), before), 'ok'); assert.equal(judged('GB', l, after(240, before), before), 'out_too_long');
  assert.equal(Date.parse(zonedToUtc('2026-10-25', 5, 0, 'Europe/London')) - Date.parse(zonedToUtc('2026-10-25', 0, 30, 'Europe/London')), 5.5 * 3_600_000, 'half past midnight to five is five and a half hours on this night');
  const spring = '2026-03-29T00:30:00.000Z', m = soup({ printedDate: { kind: 'use_by', date: '2026-03-30' }, tempAt: spring }); assert.equal(judged('GB', m, after(239, spring), spring), 'ok'); assert.equal(judged('GB', m, after(240, spring), spring), 'out_too_long');
});
test('food cannot arrive before it left', () => assert.throws(() => judged('GB', soup(), after(-1))));

const ctx = (now: string): CommandContext => ({ now, verifyCode: (c) => c === '4271', verifyArrival: (c, h) => h === 'a1' ? c === '8080' : c === '9191', plan: { pickupAt: PICK, dropoffAt: at('15:20'), receiverClosesAt: at('20:00') }, receiver: { id: 'r1', nonprofit: true } });
const must = (o: Offer, c: Command, a: Actor, now = PICK) => { const r = applyCommand(o, c, a, ctx(now)); assert.ok(r.ok, r.ok ? '' : JSON.stringify(r.error)); return r.offer; };
const fail = (o: Offer, c: Command, a: Actor, code: string, now = PICK) => { const r = applyCommand(o, c, a, ctx(now)); assert.ok(!r.ok, 'expected refusal'); assert.equal(r.error.code, code); return r; };
/** Bread and cold soup, picked up at three o'clock. The soup may be out for four hours in the UK. */
const onTheWay = (lines = [goodLine(), soup()], country = 'GB'): Offer => {
  let o = createOffer({ id: 'o1', clientKey: 'k', tenantId: 't', regionId: 'r', countryCode: country, orgPath: 'x', donorId: 'd1', receiverId: 'r1', timeZone: 'Europe/London', capturedAt: at('13:50'), pickupWindowEnd: null });
  o = must(o, { type: 'confirmFacts', lines }, human('donor'), at('14:00')); assert.equal(o.status, 'IN_REVIEW', JSON.stringify(o.ruleReport?.results.filter((x) => x.outcome !== 'PASS')));
  o = must(must(must(o, { type: 'approve' }, human('dispatcher'), at('14:10')), { type: 'charityRespond', answer: 'accept_all' }, human('charity'), at('14:20')), { type: 'claim', codeHash: 'h' }, human('volunteer'), at('14:30'));
  return must(o, { type: 'handover', code: '4271', counts: Object.fromEntries(lines.map((l) => [l.lineId, 30])), spoilage: [], packagingDamaged: false, arrivalHash: 'a1' }, human('volunteer'), PICK);
};
const arrived = (o: Offer, now: string) => must(o, { type: 'arrive', code: '8080' }, human('volunteer'), now);

test('late soup is refused and cannot be signed for, and the bread beside it is received', () => {
  const o = arrived(onTheWay(), at('19:00')); assert.equal(o.status, 'PICKED_UP', 'it still waits for a signature'); assert.deepEqual(o.arrival!.report.lines, [{ lineId: 'l1', decision: 'ALLOW' }, { lineId: 'l2', decision: 'BLOCK' }]);
  assert.deepEqual(o.events.at(-1)!.detail, { arrivedAt: at('19:00'), how: 'code', refusedLines: ['l2'] }); assert.equal(o.approval!.dispatcherId, 'u-dispatcher'); assert.equal(o.ruleReport!.decision, 'ALLOW', 'the facts and the approval stay as they were');
  const late = fail(o, { type: 'receive', result: 'received' }, human('charity'), 'rules_not_allow', at('19:05')); assert.equal(late.offer, o, 'nothing is saved'); assert.deepEqual(!late.ok && late.error.detail!['lines'], ['l2']);
  for (const more of [{ override: true }, { force: true, reason: 'it looks fine' }]) fail(o, { type: 'receive', result: 'received', lines: { l1: { received: 30 }, l2: { received: 1, reason: 'other' } }, ...more } as Command, human('charity'), 'rules_not_allow', at('19:05'));
  const done = must(o, { type: 'receive', result: 'received', lines: { l1: { received: 30 }, l2: { received: 0 } } }, human('charity'), at('19:05'));
  assert.equal(done.status, 'RECEIVED'); assert.deepEqual(done.receipt!.lines, { l1: { received: 30, refused: 0, reason: null }, l2: { received: 0, refused: 30, reason: 'rules' } });
  assert.deepEqual(done.events.at(-1)!.detail, { arrivedAt: at('19:00'), how: 'code', received: { l1: 30, l2: 0 }, refusedLines: ['l2'] });
  const all = must(arrived(onTheWay([soup({ lineId: 'l1' })]), at('19:00')), { type: 'receive', result: 'received', lines: { l1: { received: 0 } } }, human('charity'), at('19:05')); assert.equal(all.status, 'REJECTED'); assert.equal(all.receipt!.result, 'rejected');
});
test('food that came in time is received, however late the signature is', () => {
  const o = arrived(onTheWay(), at('15:20')); assert.equal(must(o, { type: 'receive', result: 'received' }, human('charity'), '2026-12-24T09:00:00.000Z').status, 'RECEIVED');
  fail(o, { type: 'receive', result: 'received', arrivedAt: at('15:10') }, human('charity'), 'time_not_valid', at('16:00')); // the code has already said when
});
test('without a code the destination states the time, between the pickup and now, and the record says so', () => {
  const o = onTheWay(), sign = (arrivedAt?: string): Command => ({ type: 'receive', result: 'received', ...(arrivedAt ? { arrivedAt } : {}) });
  for (const t of [at('14:59'), at('20:01'), 'yesterday']) assert.equal(fail(o, sign(t), human('charity'), 'time_not_valid', at('20:00')).offer, o);
  const told = must(o, sign(at('15:25')), human('charity'), at('20:00')); assert.equal(told.status, 'RECEIVED'); assert.deepEqual([told.arrival!.at, told.arrival!.by, told.arrival!.how], [at('15:25'), 'u-charity', 'stated']);
  fail(o, sign(at('19:30')), human('charity'), 'rules_not_allow', at('20:00'));
  // An app from before names no time, so the moment of signing counts. That may refuse good food and never lets late food through.
  assert.equal(must(o, sign(), human('charity'), at('15:30')).arrival!.how, 'signed'); fail(o, sign(), human('charity'), 'rules_not_allow', at('19:00')); assert.equal(must(o, { type: 'receive', result: 'rejected' }, human('charity'), at('19:00')).status, 'REJECTED');
});
test('a receipt has every line, no more than was carried, and a reason for what is refused', () => {
  const o = arrived(onTheWay(), at('15:20')), sign = (lines: object, result = 'received') => ({ type: 'receive', result, lines }) as Command, f = (lines: object, code: string, result?: string) => fail(o, sign(lines, result), human('charity'), code, at('15:30'));
  f({ l1: { received: 31 }, l2: { received: 30 } }, 'count_not_valid'); f({ l1: { received: -1 }, l2: { received: 30 } }, 'count_not_valid'); f({ l1: { received: 1.5 }, l2: { received: 30 } }, 'count_not_valid'); f({ l1: { received: 30 } }, 'count_not_valid'); f({ l1: { received: 30 }, l2: { received: 30 }, l3: { received: 1 } }, 'count_not_valid'); f({ l1: { received: 30 }, l2: { received: 0, reason: 'other' } }, 'count_not_valid', 'rejected');
  f({ l1: { received: 30 }, l2: { received: 20 } }, 'finding_required'); f({ l1: { received: 30 }, l2: { received: 20, reason: 'rules' } }, 'finding_required');
  const done = must(o, sign({ l1: { received: 30 }, l2: { received: 20, reason: 'damaged' } }), human('charity'), at('15:30')); assert.deepEqual(done.receipt!.lines!['l2'], { received: 20, refused: 10, reason: 'damaged' });
  assert.deepEqual(must(o, sign({ l1: { received: 0, reason: 'quality' }, l2: { received: 0, reason: 'quality' } }, 'rejected'), human('charity'), at('15:30')).status, 'REJECTED');
});
test('five wrong codes lock the arrival until the dispatcher sends another, and the first code opens nothing here', () => {
  let o = onTheWay(); const say = (code: string): Command => ({ type: 'arrive', code });
  for (const [i, c] of ['4271', '0000', '1111', '2222'].entries()) { o = fail(o, say(c), human('volunteer'), 'wrong_code', at('15:20')).offer; assert.equal(o.arrivalCode!.attempts, i + 1); }
  o = fail(o, say('3333'), human('volunteer'), 'handover_locked', at('15:20')).offer; fail(o, say('8080'), human('volunteer'), 'handover_locked', at('15:20')); assert.equal(isMine(o, 'dispatcher', 'u-dispatcher'), true); assert.equal(o.arrival, undefined);
  for (const r of ['volunteer', 'charity', 'donor', 'admin'] as const) fail(o, { type: 'reissueArrivalCode', codeHash: 'a2' }, human(r), 'role_not_permitted');
  assert.equal(must(o, { type: 'receive', result: 'received', arrivedAt: at('15:20') }, human('charity'), at('15:30')).status, 'RECEIVED', 'the destination can sign alone meanwhile');
  o = must(o, { type: 'reissueArrivalCode', codeHash: 'a2' }, human('dispatcher'), at('15:22')); fail(o, say('8080'), human('volunteer'), 'wrong_code', at('15:23')); o = must(o, say('9191'), human('volunteer'), at('15:23')); assert.equal(o.arrival!.at, at('15:23'));
  fail(o, say('9191'), human('volunteer'), 'wrong_status', at('15:40')); fail(o, { type: 'reissueArrivalCode', codeHash: 'a3' }, human('dispatcher'), 'wrong_status', at('15:40')); // one arrival, once
});
test('only the volunteer of the run arrives, and only after the pickup', () => {
  const o = onTheWay(); fail(o, { type: 'arrive', code: '8080' }, human('volunteer', 'u-other'), 'not_your_run'); for (const r of ['charity', 'donor', 'dispatcher', 'admin'] as const) fail(o, { type: 'arrive', code: '8080' }, human(r), 'role_not_permitted');
  fail(o, { type: 'arrive', code: '8080' }, { kind: 'model', provider: 'm', model: 'm' }, 'model_not_permitted'); fail({ ...o, status: 'CLAIMED' }, { type: 'arrive', code: '8080' }, human('volunteer'), 'wrong_status');
  const { arrivalCode: _, ...old } = o; fail(old as Offer, { type: 'arrive', code: '8080' }, human('volunteer'), 'wrong_status'); assert.equal(must(old as Offer, { type: 'receive', result: 'received', arrivedAt: at('15:10') }, human('charity'), at('15:30')).status, 'RECEIVED', 'a run from before this check');
});
