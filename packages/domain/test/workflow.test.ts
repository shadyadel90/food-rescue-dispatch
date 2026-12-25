import test from 'node:test';
import assert from 'node:assert/strict';
import { applyCommand, createOffer, dueNext, factsDelta, isMine, type Actor, type Offer, type Command, type CommandContext } from '../src/index.ts';
import { goodLine } from './fixtures.ts';

const donor: Actor = { kind: 'human', userId: 'u-donor', role: 'donor' };
const dispatcher: Actor = { kind: 'human', userId: 'u-disp', role: 'dispatcher' };
const volunteer: Actor = { kind: 'human', userId: 'u-vol', role: 'volunteer' };
const charity: Actor = { kind: 'human', userId: 'u-char', role: 'charity' };
const model: Actor = { kind: 'model', provider: 'mock', model: 'stub' };
const system: Actor = { kind: 'system', name: 'timer' };
const at = (hhmm: string) => `2026-12-23T${hhmm}:00.000Z`;
const ctx = (now = at('14:00')): CommandContext => ({ now, verifyCode: (c) => c === '4271', plan: { pickupAt: at('15:00'), dropoffAt: at('15:40'), receiverClosesAt: at('20:00') }, receiver: { id: 'r1', nonprofit: true } });
const fresh = () => createOffer({ id: 'o1', clientKey: 'k1', tenantId: 't1', regionId: 'reg1', countryCode: 'EG', orgPath: 'eg.alex', donorId: 'd1', receiverId: 'r1', timeZone: 'Africa/Cairo', capturedAt: at('13:50'), pickupWindowEnd: at('19:00') });
const must = (o: Offer, c: Command, a: Actor, x = ctx()) => { const r = applyCommand(o, c, a, x); assert.ok(r.ok, r.ok ? '' : JSON.stringify(r.error)); return r.offer; };
const fail = (o: Offer, c: Command, a: Actor, code: string, x = ctx()) => { const r = applyCommand(o, c, a, x); assert.ok(!r.ok, 'expected refusal'); assert.equal(r.error.code, code); return r.offer; };
const reviewed = (line = goodLine()) => must(must(fresh(), { type: 'recordExtraction', lines: [line], warnings: [], questions: 0 }, model), { type: 'confirmFacts', lines: [line] }, donor);
const claimed = () => must(must(must(reviewed(), { type: 'approve' }, dispatcher), { type: 'charityRespond', answer: 'accept_all' }, charity), { type: 'claim', codeHash: 'h' }, volunteer);

test('happy path from messy offer to receipt', () => {
  let o = claimed();
  assert.equal(o.status, 'CLAIMED');
  o = must(o, { type: 'handover', code: '4271', counts: { l1: 38 }, spoilage: [], packagingDamaged: false }, volunteer, ctx(at('15:05')));
  assert.equal(o.status, 'PICKED_UP');
  assert.equal(o.approval!.dispatcherId, 'u-disp');
  o = must(o, { type: 'receive', result: 'received' }, charity, ctx(at('15:45')));
  assert.equal(o.status, 'RECEIVED');
  assert.ok(o.events.some((e) => e.actor.kind === 'model') && o.events.some((e) => e.actor.kind === 'human'));
});

test('the model can only record an extraction or raise a warning', () => {
  const o = reviewed();
  for (const c of [{ type: 'approve' }, { type: 'confirmFacts', lines: [goodLine()] }, { type: 'claim', codeHash: 'h' }, { type: 'receive', result: 'received' }, { type: 'resolveWarning', warningId: 'w' }, { type: 'cancel' }] as Command[])
    fail(o, c, model, 'model_not_permitted');
  assert.equal(o.approval, null);
});
test('approval needs a dispatcher', () => { fail(reviewed(), { type: 'approve' }, donor, 'role_not_permitted'); fail(reviewed(), { type: 'approve' }, system, 'role_not_permitted'); });
test('a blocked or held offer cannot be approved, whatever the payload says', () => {
  const blocked = reviewed(goodLine({ servedBefore: true })); assert.equal(blocked.status, 'BLOCKED');
  const held = reviewed(goodLine({ allergens: null })); assert.equal(held.status, 'ON_HOLD');
  for (const o of [blocked, held]) fail(o, { type: 'approve', override: true, force: true } as unknown as Command, dispatcher, 'wrong_status');
  fail(blocked, { type: 'override' } as unknown as Command, dispatcher, 'unknown_command');
});
test('approval runs the rules again: an ALLOW that has gone stale is not dispatched', () => {
  const o = reviewed(goodLine({ packaged: false }));
  const late: CommandContext = { ...ctx('2026-12-24T03:30:00.000Z'), plan: { pickupAt: '2026-12-24T03:40:00.000Z', dropoffAt: '2026-12-24T04:30:00.000Z', receiverClosesAt: '2026-12-24T09:00:00.000Z' } };
  const after = fail({ ...o, pickupWindowEnd: null }, { type: 'approve' }, dispatcher, 'rules_not_allow', late);
  assert.equal(after.status, 'BLOCKED');
});
test('a warning raised after the check sends the offer back to HOLD', () => {
  const o = must(reviewed(), { type: 'raiseWarning', code: 'possible_mould', lineId: 'l1', params: {} }, model);
  assert.equal(o.status, 'ON_HOLD');
  assert.equal(o.warnings.length, 1);
});
test('only a person closes a warning, by confirming a fact', () => {
  let o = must(reviewed(), { type: 'raiseWarning', code: 'quantity_conflict', lineId: 'l1', params: { voice: 20, photo: 8 } }, model);
  o = must(o, { type: 'resolveWarning', warningId: o.warnings[0]!.id }, donor);
  assert.equal(o.status, 'IN_REVIEW');
  assert.equal(o.warnings[0]!.resolvedBy, 'u-donor');
});
test('wrong handover codes are counted and the fifth locks the handover', () => {
  let o = claimed();
  const h: Command = { type: 'handover', code: '0000', counts: { l1: 38 }, spoilage: [], packagingDamaged: false };
  for (let i = 1; i <= 4; i++) { o = fail(o, h, volunteer, 'wrong_code'); assert.equal(o.handover!.attempts, i); assert.equal(o.status, 'CLAIMED'); }
  o = fail(o, h, volunteer, 'handover_locked');
  o = fail(o, { ...h, code: '4271' } as Command, volunteer, 'handover_locked');
  o = must(o, { type: 'reissueCode', codeHash: 'h2' }, dispatcher);
  assert.equal(must(o, { ...h, code: '4271' } as Command, volunteer).status, 'PICKED_UP');
});
test('only the volunteer who claimed it can pick it up', () => { fail(claimed(), { type: 'handover', code: '4271', counts: { l1: 1 }, spoilage: [], packagingDamaged: false }, { kind: 'human', userId: 'other', role: 'volunteer' }, 'not_your_run'); });
test('mould found at the door blocks the pickup even with the right code', () => {
  const o = fail(claimed(), { type: 'handover', code: '4271', counts: { l1: 38 }, spoilage: ['mould'], packagingDamaged: false }, volunteer, 'rules_not_allow');
  assert.equal(o.status, 'BLOCKED');
});
test('the history keeps what a person changed, and nothing else', () => {
  const o = must(must(fresh(), { type: 'recordExtraction', lines: [goodLine({ quantity: 40, allergens: null })], warnings: [], questions: 0 }, model), { type: 'confirmFacts', lines: [goodLine({ quantity: 35 }), goodLine({ lineId: 'l2' })] }, donor);
  const d = o.events.at(-1)!.detail; assert.deepEqual(d['changed'], { l1: { quantity: [40, 35], allergens: [null, goodLine().allergens] } }); assert.deepEqual(d['added'], ['l2']); assert.equal(d['removed'], undefined);
  assert.deepEqual(factsDelta(o.lines, o.lines), {});
});
test('damage at the door stops the pickup even when another line of the offer is still fine', () => {
  const lines = [goodLine(), goodLine({ lineId: 'l2' })];
  let o = must(must(fresh(), { type: 'recordExtraction', lines, warnings: [], questions: 0 }, model), { type: 'confirmFacts', lines }, donor);
  o = must(must(must(o, { type: 'approve' }, dispatcher), { type: 'charityRespond', answer: 'accept_part', quantities: { l1: 10 } }, charity), { type: 'claim', codeHash: 'h' }, volunteer);
  o = fail(o, { type: 'handover', code: '4271', counts: { l1: 10 }, spoilage: [], packagingDamaged: true }, volunteer, 'rules_not_allow');
  assert.equal(o.status, 'IN_REVIEW'); assert.equal(o.approval, null); assert.equal(o.handover!.at, null);
});
test('a count above what was approved is refused', () => { fail(claimed(), { type: 'handover', code: '4271', counts: { l1: 90 }, spoilage: [], packagingDamaged: false }, volunteer, 'count_not_valid'); });
test('partial acceptance caps the count', () => {
  let o = must(reviewed(), { type: 'approve' }, dispatcher);
  o = must(o, { type: 'charityRespond', answer: 'accept_part', quantities: { l1: 10 } }, charity);
  o = must(o, { type: 'claim', codeHash: 'h' }, volunteer);
  fail(o, { type: 'handover', code: '4271', counts: { l1: 38 }, spoilage: [], packagingDamaged: false }, volunteer, 'count_not_valid');
});
test('the record cannot close without a named receiver (R11)', () => {
  let o = must(claimed(), { type: 'handover', code: '4271', counts: { l1: 38 }, spoilage: [], packagingDamaged: false }, volunteer);
  fail({ ...o, receiverId: null }, { type: 'receive', result: 'received' }, charity, 'record_incomplete');
});
test('expiry is allowed only for the timer or a dispatcher, never after pickup', () => {
  assert.equal(must(reviewed(), { type: 'expire' }, dispatcher).status, 'EXPIRED');
  fail(reviewed(), { type: 'expire' }, volunteer, 'role_not_permitted');
});
test('the timer waits until an offer is due', () => {
  const o = reviewed(); assert.deepEqual(dueNext(o), { at: at('19:00'), command: 'expire' });
  fail(o, { type: 'expire' }, system, 'not_due', ctx(at('18:59'))); assert.equal(must(o, { type: 'expire' }, system, ctx(at('19:00'))).status, 'EXPIRED');
  assert.equal(dueNext({ ...o, pickupWindowEnd: null })!.at, '2026-12-24T13:50:00.000Z');
});
test('a run nobody picks up goes back to the list, and the old code stops working', () => {
  const o = claimed(); assert.deepEqual(dueNext(o), { at: at('15:30'), command: 'releaseClaim' });
  fail(o, { type: 'releaseClaim' }, system, 'not_due', ctx(at('15:29'))); const back = must(o, { type: 'releaseClaim' }, system, ctx(at('15:30')));
  assert.equal(back.status, 'ACCEPTED'); assert.equal(back.handover, null); assert.equal(dueNext(back)!.command, 'expire');
  assert.equal(dueNext({ ...o, pickupWindowEnd: at('15:00') })!.command, 'expire');
  const done = must(o, { type: 'handover', code: '4271', counts: { l1: 38 }, spoilage: [], packagingDamaged: false }, volunteer); assert.deepEqual(dueNext(done), { at: at('16:00'), command: 'flagReceipt' });
});
const pickedUp = () => must(claimed(), { type: 'handover', code: '4271', counts: { l1: 38 }, spoilage: [], packagingDamaged: false }, volunteer);
test('a run that nobody signs for comes back to the dispatcher, who can end it with a reason', () => {
  const o = pickedUp(), close = { type: 'closeUnconfirmed', reason: 'no_answer' } as Command;
  assert.equal(isMine(o, 'dispatcher', 'u-disp'), false);
  fail(o, { type: 'flagReceipt' }, system, 'not_due', ctx(at('15:59'))); fail(o, close, dispatcher, 'not_due', ctx(at('15:59')));
  const late = must(o, { type: 'flagReceipt' }, system, ctx(at('16:00')));
  assert.equal(late.status, 'PICKED_UP'); assert.equal(isMine(late, 'dispatcher', 'u-disp'), true); assert.equal(isMine(late, 'charity', 'u-char'), true); assert.equal(dueNext(late), null, 'one notice, not one every half minute');
  assert.equal(must(late, { type: 'receive', result: 'received' }, charity, ctx(at('18:00'))).status, 'RECEIVED', 'the charity can still sign');
  for (const x of [donor, volunteer, charity, system]) fail(late, close, x, 'role_not_permitted', ctx(at('16:10')));
  fail(late, close, model, 'model_not_permitted', ctx(at('16:10'))); fail(late, { type: 'closeUnconfirmed' } as unknown as Command, dispatcher, 'finding_required', ctx(at('16:10')));
  const over = must(late, close, dispatcher, ctx(at('16:10')));
  assert.equal(over.status, 'CANCELLED'); assert.equal(over.receipt, null, 'nobody confirmed a receipt'); assert.deepEqual(over.closure, { userId: 'u-disp', at: at('16:10'), reason: 'no_answer' });
  assert.equal(over.events.at(-1)!.type, 'closed_without_receipt'); fail(over, { type: 'receive', result: 'received' }, charity, 'wrong_status');
  assert.equal(must(o, close, dispatcher, ctx(at('16:10'))).status, 'CANCELLED', 'the timer does not have to have run');
  fail(claimed(), close, dispatcher, 'wrong_status', ctx(at('18:00')));
});
test('a version that already has a stored result is never used again', () => {
  const o = must(fresh(), { type: 'confirmFacts', lines: [goodLine()] }, donor, { ...ctx(), savedVersion: 3 }); assert.equal(o.factsVersion, 4);
  const next = must(o, { type: 'approve' }, dispatcher, { ...ctx(), savedVersion: 4 }); assert.equal(next.factsVersion, 5); assert.equal(next.approval!.factsVersion, 5);
  assert.equal(must(fresh(), { type: 'confirmFacts', lines: [goodLine()] }, donor).factsVersion, 1);
});
test('the second volunteer is told that the run is taken', () => { fail(claimed(), { type: 'claim', codeHash: 'h2' }, { ...volunteer, userId: 'u-vol-2' } as Actor, 'already_claimed'); });
test('whoever stated the facts cannot approve them', () => {
  const o = must(reviewed(), { type: 'confirmFacts', lines: [goodLine()] }, dispatcher);
  fail(o, { type: 'approve' }, dispatcher, 'same_person'); assert.equal(must(o, { type: 'approve' }, { ...dispatcher, userId: 'u-disp-2' } as Actor).status, 'OFFERED');
});
test('whoever settled a warning cannot approve the offer either', () => {
  const seen = must(fresh(), { type: 'recordExtraction', lines: [goodLine()], warnings: [{ code: 'possible_mould', lineId: null, params: {} }], questions: 0 }, model);
  const o = must(must(seen, { type: 'confirmFacts', lines: [goodLine()] }, donor), { type: 'resolveWarning', warningId: 'w1', finding: 'not_present' }, dispatcher); assert.equal(o.status, 'IN_REVIEW');
  assert.equal(o.events.at(-1)!.detail['warning'], 'possible_mould');
  fail(o, { type: 'approve' }, dispatcher, 'same_person'); assert.equal(must(o, { type: 'approve' }, { ...dispatcher, userId: 'u-disp-2' } as Actor).status, 'OFFERED');
});
test('a line that is renamed or left out cannot hide what the reader saw', () => {
  const read = must(fresh(), { type: 'recordExtraction', lines: [goodLine({ fillings: ['meat'] })], warnings: [], questions: 0 }, model);
  for (const lines of [[goodLine({ lineId: 'l9' })], [goodLine({ lineId: 'l2' }), goodLine({ lineId: 'l3' })]]) {
    const o = must(read, { type: 'confirmFacts', lines }, donor); assert.equal(o.status, 'ON_HOLD'); assert.equal(o.warnings.at(-1)!.code, 'safety_fact_changed');
  }
  assert.equal(must(read, { type: 'confirmFacts', lines: [goodLine({ lineId: 'l9' })] }, dispatcher).status, 'IN_REVIEW');
});
test('commands never mutate the offer they were given', () => { const o = reviewed(); const s = JSON.stringify(o); applyCommand(o, { type: 'approve' }, dispatcher, ctx()); assert.equal(JSON.stringify(o), s); });
test('a blocked offer is final: facts cannot be edited until it passes', () => {
  const blocked = reviewed(goodLine({ servedBefore: true }));
  fail(blocked, { type: 'confirmFacts', lines: [goodLine()] }, donor, 'wrong_status');
  fail(blocked, { type: 'confirmFacts', lines: [goodLine()] }, dispatcher, 'wrong_status');
});
test('suspected mould survives a donor confirming the facts, and only a dispatcher finding closes it', () => {
  let o = must(fresh(), { type: 'recordExtraction', lines: [goodLine()], warnings: [{ code: 'possible_mould', lineId: 'l1', params: {} }], questions: 0 }, model);
  o = must(o, { type: 'confirmFacts', lines: [goodLine()] }, donor);
  assert.equal(o.status, 'ON_HOLD');
  const id = o.warnings[0]!.id;
  fail(o, { type: 'resolveWarning', warningId: id, finding: 'not_present' }, donor, 'role_not_permitted');
  fail(o, { type: 'resolveWarning', warningId: id }, dispatcher, 'finding_required');
  assert.equal(must(o, { type: 'resolveWarning', warningId: id, finding: 'not_present' }, dispatcher).status, 'IN_REVIEW');
  assert.equal(must(o, { type: 'resolveWarning', warningId: id, finding: 'confirmed' }, dispatcher).status, 'BLOCKED');
});
for (const [name, draft, said] of [
  ['an expired label', { printedDate: { kind: 'use_by', date: '2026-12-22' } }, { printedDate: null }],
  ['a cheese filling', { itemCode: 'plain_pate', fillings: ['cheese'], needsChilling: true }, { itemCode: 'plain_pate' }],
  ['a cream cake', { itemCode: 'cream_cake', fillings: ['cream'] }, {}],
] as const) test(`a donor cannot quietly edit away ${name}`, () => {
  let o = must(fresh(), { type: 'recordExtraction', lines: [goodLine(draft as object)], warnings: [], questions: 0 }, model);
  o = must(o, { type: 'confirmFacts', lines: [goodLine(said)] }, donor);
  assert.equal(o.status, 'ON_HOLD');
  assert.equal(o.warnings.at(-1)!.code, 'safety_fact_changed');
  fail(o, { type: 'resolveWarning', warningId: o.warnings.at(-1)!.id }, donor, 'role_not_permitted');
  o = must(o, { type: 'confirmFacts', lines: [goodLine(said)] }, donor); // saying it twice does not help
  assert.equal(o.status, 'ON_HOLD');
});

test('giving a run back buys no new tries at the code', () => {
  const wrong = (i: number): Command => ({ type: 'handover', code: `${1000 + i}`, counts: { l1: 10 }, spoilage: [], packagingDamaged: false });
  let o = claimed(); for (let i = 0; i < 3; i++) o = fail(o, wrong(i), volunteer, 'wrong_code');
  o = must(must(o, { type: 'releaseClaim' }, volunteer), { type: 'claim', codeHash: 'h' }, { ...volunteer, userId: 'u-vol-2' } as Actor); assert.equal(o.handover!.attempts, 3);
  o = fail(o, wrong(3), { ...volunteer, userId: 'u-vol-2' } as Actor, 'wrong_code'); o = fail(o, wrong(4), { ...volunteer, userId: 'u-vol-2' } as Actor, 'handover_locked');
  fail(o, { type: 'releaseClaim' }, { ...volunteer, userId: 'u-vol-2' } as Actor, 'handover_locked');
  const timed = must(must(o, { type: 'releaseClaim' }, system, ctx(at('16:30'))), { type: 'claim', codeHash: 'h' }, volunteer); assert.equal(timed.handover!.locked, true, 'the timer opens no lock');
  const desk = must(must(o, { type: 'releaseClaim' }, dispatcher), { type: 'claim', codeHash: 'h' }, volunteer); assert.equal(desk.handover!.attempts, 0, 'a dispatcher does');
});
test('a judgement about facts that have changed since is refused', () => {
  const old = reviewed(), now = must(old, { type: 'confirmFacts', lines: [goodLine({ allergens: ['gluten_wheat', 'milk'] })] }, donor), looked = { ...ctx(), seen: old.factsVersion };
  fail(now, { type: 'approve' }, dispatcher, 'facts_changed', looked); fail(now, { type: 'confirmFacts', lines: old.lines }, dispatcher, 'facts_changed', looked);
  assert.equal(must(now, { type: 'approve' }, dispatcher, { ...ctx(), seen: now.factsVersion }).status, 'OFFERED');
});
test('a date that was read beside an unreadable label cannot be typed away', () => {
  const read = must(fresh(), { type: 'recordExtraction', lines: [goodLine({ printedDate: { kind: 'unreadable', date: null } })], warnings: [{ code: 'label_unreadable', lineId: 'l1', params: { read: '2026-12-20' } }], questions: 0 }, model);
  for (const printedDate of [{ kind: 'use_by', date: '2026-12-25' }, null] as const) { const o = must(read, { type: 'confirmFacts', lines: [goodLine({ printedDate })] }, donor); assert.equal(o.status, 'ON_HOLD'); assert.ok(o.warnings.some((w) => w.code === 'safety_fact_changed' && w.resolvedBy === null)); }
  assert.equal(must(read, { type: 'confirmFacts', lines: [goodLine({ printedDate: { kind: 'use_by', date: '2026-12-20' } })] }, donor).status, 'BLOCKED');
});
