import test from 'node:test';
import assert from 'node:assert/strict';
import { applyCommand, createOffer, dueNext, misfits, packForCountry, rankDestinations, type Actor, type Command, type CommandContext, type Destination, type LineFacts, type Offer } from '../src/index.ts';
import { goodLine } from './fixtures.ts';

const at = (hhmm: string) => `2026-12-23T${hhmm}:00.000Z`, EG = packForCountry('EG');
const human = (role: 'donor' | 'dispatcher' | 'volunteer' | 'charity', userId = `u-${role}`): Actor => ({ kind: 'human', userId, role });
const timer: Actor = { kind: 'system', name: 'timer' };
const place = (id: string, meters: number, over: Partial<Destination> = {}): Destination => ({ id, nonprofit: true, accepts: [], closed: false, opensAt: null, closesAt: at('20:00'), pickupAt: at('14:45'), dropoffAt: at('15:10'), meters, ...over });
const near = place('near', 100), mid = place('mid', 200), far = place('far', 300);
const ctx = (destinations: Destination[], now = at('14:00')): CommandContext => ({ now, destinations, verifyCode: (c) => c === '4271', plan: { pickupAt: at('14:45'), dropoffAt: at('15:10'), receiverClosesAt: null }, receiver: null });
const milk: Partial<LineFacts> = { itemCode: 'milk', keptAs: 'chilled', tempC: 4, tempAt: at('13:50'), minutesOut: 0, needsChilling: true, allergens: ['milk'], printedDate: { kind: 'use_by', date: '2026-12-26' }, review: { by: 'u-x', at: at('13:55'), ok: true } };
const fresh = (receiverId: string | null = null, countryCode = 'EG') => createOffer({ id: 'o1', clientKey: 'k1', tenantId: 't1', regionId: 'reg1', countryCode, orgPath: 'eg.alex', donorId: 'd1', receiverId, timeZone: 'Africa/Cairo', capturedAt: at('13:50'), pickupWindowEnd: at('19:00') });
const must = (o: Offer, c: Command, a: Actor, x: CommandContext) => { const r = applyCommand(o, c, a, x); assert.ok(r.ok, r.ok ? '' : JSON.stringify(r.error)); return r.offer; };
const fail = (o: Offer, c: Command, a: Actor, code: string, x: CommandContext) => { const r = applyCommand(o, c, a, x); assert.ok(!r.ok, 'expected refusal'); assert.equal(r.error.code, code); return r.offer; };
const confirmed = (all: Destination[], line: Partial<LineFacts> = {}, o = fresh()) => must(o, { type: 'confirmFacts', lines: [goodLine(line)] }, human('donor'), ctx(all));
const offered = (all: Destination[]) => must(confirmed(all), { type: 'approve' }, human('dispatcher'), ctx(all));
const no: Command = { type: 'charityRespond', answer: 'decline' };

test('the nearest place is closed on arrival and the next takes no milk, so the third is proposed', () => {
  const all = [far, place('near', 100, { closesAt: at('15:00') }), place('mid', 200, { accepts: ['dry_bakery', 'produce'] })], o = confirmed(all, milk);
  assert.equal(o.receiverId, 'far'); assert.equal(o.status, 'IN_REVIEW'); assert.equal(o.pickedBy, undefined);
  assert.deepEqual(rankDestinations(o, all, EG).map((x) => [x.to.id, x.misfits]), [['far', []], ['near', ['not_open']], ['mid', ['not_accepted']]]);
  assert.equal(confirmed([far, near, mid]).receiverId, 'near');
});
test('a place that is not open yet, has no hours, is closed by an admin or is no known nonprofit is not proposed', () => {
  const o = fresh();
  assert.deepEqual(misfits(o, place('x', 1, { opensAt: at('16:00') }), EG), ['not_open']); assert.deepEqual(misfits(o, place('x', 1, { closesAt: null }), EG), ['not_open']);
  assert.deepEqual(misfits(o, place('x', 1, { nonprofit: null }), EG), []); assert.deepEqual(misfits(o, place('x', 1, { nonprofit: null }), packForCountry('US')), ['nonprofit_unknown']);
  assert.equal(confirmed([place('shut', 1, { closed: true }), mid, far]).receiverId, 'mid');
});
test('with several places and none that fits, the food is held and a dispatcher can pick one', () => {
  const all = [place('near', 100, { accepts: ['frozen'] }), place('mid', 200, { accepts: ['drinks'] })], o = confirmed(all);
  assert.equal(o.receiverId, null); assert.equal(o.status, 'ON_HOLD'); assert.ok(o.ruleReport!.results.some((r) => r.outcome === 'HOLD' && r.reason === 'no_destination'));
  fail(o, { type: 'approve' }, human('dispatcher'), 'wrong_status', ctx(all));
  const picked = must(o, { type: 'setDestination', destinationId: 'mid' }, human('dispatcher'), ctx(all)); assert.equal(picked.status, 'IN_REVIEW'); assert.equal(picked.pickedBy, 'u-dispatcher');
  assert.equal(must(picked, { type: 'approve' }, human('dispatcher'), ctx(all)).status, 'OFFERED', 'picking a place states no fact, so the same person may approve');
});
test('a picked place makes a new version of the facts, with the rules run again and no approval', () => {
  const all = [near, mid], o = confirmed(all), p = must(o, { type: 'setDestination', destinationId: 'mid' }, human('dispatcher'), ctx(all));
  assert.equal(p.factsVersion, o.factsVersion + 1); assert.equal(p.approval, null); assert.equal(p.receiverId, 'mid'); assert.deepEqual(p.events.at(-1)!.detail, { factsVersion: p.factsVersion, decision: 'ALLOW', destination: 'mid' });
  assert.equal(must(p, { type: 'confirmFacts', lines: [goodLine({ quantity: 12 })] }, human('donor'), ctx(all)).receiverId, 'mid', 'the pick stays when the facts are stated again');
  fail(o, { type: 'setDestination', destinationId: 'mid' }, human('dispatcher'), 'facts_changed', { ...ctx(all), seen: o.factsVersion - 1 });
});
test('only a dispatcher picks, only before the approval, and only an open place of the area', () => {
  const all = [near, mid, place('shut', 5, { closed: true })], o = confirmed(all), pick = (destinationId: string): Command => ({ type: 'setDestination', destinationId });
  for (const r of ['donor', 'volunteer', 'charity'] as const) fail(o, pick('mid'), human(r), 'role_not_permitted', ctx(all));
  fail(o, pick('mid'), { kind: 'model', provider: 'm', model: 'x' }, 'model_not_permitted', ctx(all));
  for (const id of ['shut', 'elsewhere']) fail(o, pick(id), human('dispatcher'), 'destination_not_found', ctx(all));
  fail(offered(all), pick('mid'), human('dispatcher'), 'wrong_status', ctx(all));
});
test('the rules judge a pick: one that they would block is refused and ends nothing', () => {
  const late = place('late', 50, { closesAt: at('15:00') }), early = place('early', 60, { opensAt: at('16:00') }), all = [near, late, early], o = confirmed(all);
  assert.equal(fail(o, { type: 'setDestination', destinationId: 'late' }, human('dispatcher'), 'destination_blocked', ctx(all)), o);
  const held = must(o, { type: 'setDestination', destinationId: 'early' }, human('dispatcher'), ctx(all)); assert.equal(held.status, 'ON_HOLD'); assert.ok(held.ruleReport!.results.some((r) => r.reason === 'dropoff_too_early'));
});
test('a "no" goes back to the dispatcher with the next place filled in, and the last "no" ends it', () => {
  const all = [near, mid]; let o = must(offered(all), no, human('charity'), ctx(all, at('14:05')));
  assert.equal(o.status, 'IN_REVIEW'); assert.equal(o.receiverId, 'mid'); assert.equal(o.approval, null); assert.equal(o.answerBy, undefined); assert.deepEqual(o.declined, [{ destinationId: 'near', reason: 'no', at: at('14:05') }]);
  assert.equal(o.events.at(-1)!.type, 'charity_declined');
  o = must(o, { type: 'approve' }, human('dispatcher'), ctx(all, at('14:06'))); assert.equal(o.answerBy, undefined, 'nobody else is left to ask');
  o = must(o, no, human('charity'), ctx(all, at('14:07'))); assert.equal(o.status, 'DECLINED'); assert.equal(o.declined!.length, 2);
});
test('no answer in 20 minutes does the same, once, and never before', () => {
  const all = [near, mid], o = offered(all); assert.deepEqual(dueNext(o), { at: at('14:20'), command: 'noAnswer' });
  fail(o, { type: 'noAnswer' }, timer, 'not_due', ctx(all, at('14:19'))); fail(o, { type: 'noAnswer' }, human('dispatcher'), 'role_not_permitted', ctx(all, at('14:30')));
  const next = must(o, { type: 'noAnswer' }, timer, ctx(all, at('14:20'))); assert.equal(next.status, 'IN_REVIEW'); assert.equal(next.receiverId, 'mid'); assert.equal(next.declined![0]!.reason, 'no_answer');
  fail(next, { type: 'noAnswer' }, timer, 'wrong_status', ctx(all, at('14:20')));
  const yes = must(o, { type: 'charityRespond', answer: 'accept_all' }, human('charity'), ctx(all, at('14:10'))); assert.equal(yes.answerBy, undefined); assert.equal(dueNext(yes)!.command, 'expire');
});
test('a place that has not answered keeps the offer when nobody is left to ask by then', () => {
  const all = [near, mid], o = offered(all), alone = must(o, { type: 'noAnswer' }, timer, ctx([near, place('mid', 200, { closed: true })], at('14:20')));
  assert.equal(alone.status, 'OFFERED'); assert.equal(alone.receiverId, 'near'); assert.equal(alone.declined, undefined); assert.ok(alone.approval); assert.equal(alone.factsVersion, o.factsVersion); assert.deepEqual(dueNext(alone), { at: at('19:00'), command: 'expire' });
});
test('an area with one destination works as before', () => {
  const o = confirmed([near], {}, fresh('near')); assert.equal(o.receiverId, 'near');
  const sent = must(o, { type: 'approve' }, human('dispatcher'), ctx([near])); assert.equal(sent.answerBy, undefined); assert.deepEqual(dueNext(sent), { at: at('19:00'), command: 'expire' });
  const end = must(sent, no, human('charity'), ctx([near])); assert.equal(end.status, 'DECLINED'); assert.equal('declined' in end, false);
  assert.equal(confirmed([place('near', 100, { closesAt: at('15:00') })], {}, fresh('near')).status, 'BLOCKED');
  assert.equal(confirmed([place('near', 100, { nonprofit: null })], {}, fresh('near', 'US')).ruleReport!.results.some((r) => r.reason === 'nonprofit_unknown'), true);
});
test('an approval for a place that has closed meanwhile is refused, and the next place waits to be seen', () => {
  const o = confirmed([near, mid]), later = [place('near', 100, { closesAt: at('15:00') }), mid];
  const r = fail(o, { type: 'approve' }, human('dispatcher'), 'destination_changed', ctx(later)); assert.equal(r.status, 'IN_REVIEW'); assert.equal(r.receiverId, 'mid'); assert.equal(r.approval, null);
  assert.equal(must(r, { type: 'approve' }, human('dispatcher'), ctx(later)).status, 'OFFERED');
});
test('a run on its way goes on when an admin closes the place, but no new food goes there', () => {
  const all = [near, mid], shut = [{ ...near, closed: true }, mid]; let o = must(offered(all), { type: 'charityRespond', answer: 'accept_all' }, human('charity'), ctx(all)); o = must(o, { type: 'claim', codeHash: 'h' }, human('volunteer'), ctx(all));
  assert.equal(must(o, { type: 'handover', code: '4271', counts: { l1: 40 }, spoilage: [], packagingDamaged: false }, human('volunteer'), ctx(shut)).status, 'PICKED_UP');
  assert.equal(must(confirmed(all), { type: 'confirmFacts', lines: [goodLine()] }, human('donor'), ctx(shut)).receiverId, 'mid');
});
test('a new place never keeps what another one accepted', () => {
  const all = [near, mid]; let o = must(offered(all), { type: 'charityRespond', answer: 'accept_all' }, human('charity'), ctx(all)); o = must(o, { type: 'claim', codeHash: 'h' }, human('volunteer'), ctx(all));
  o = must(o, { type: 'raiseWarning', code: 'possible_mould', lineId: 'l1', params: {} }, human('volunteer'), ctx(all)); assert.equal(o.status, 'ON_HOLD');
  o = must(o, { type: 'setDestination', destinationId: 'mid' }, human('dispatcher'), ctx(all)); assert.deepEqual([o.charity, o.claim, o.handover], [null, null, null]); assert.equal(o.status, 'ON_HOLD', 'the warning still holds it');
});
test('no destination, whatever else is true, is never allowed', () => {
  const o = confirmed([]); assert.equal(o.status, 'ON_HOLD'); assert.equal(o.receiverId, null);
});
