import test from 'node:test';
import assert from 'node:assert/strict';
import type { LineFacts, Offer } from '@frd/domain';
import { SampleServer } from './sample.ts';

const noon = () => Date.parse('2026-12-23T12:00:00Z');
const open = async (key: 'GB' | 'EG' = 'GB') => {
  const s = await new SampleServer(key, noon).seed();
  const call = async <T = { offer: Offer; error?: string }>(who: string, method: string, path: string, body?: unknown) => { const a = await s.handle(method, path, who, body); return { status: a.status, ...(a.body as T) }; };
  const list = async (who: string, state = 'open') => (await call<{ offers: Offer[] }>(who, 'GET', `v1/offers?state=${state}`)).offers;
  const step = (who: string, o: Offer, cmd: object) => call(who, 'POST', `v1/offers/${o.id}/commands?lang=en`, { ...cmd, seen: o.factsVersion });
  return { call, list, step };
};
for (const key of ['GB', 'EG'] as const) test(`${key}: every role finds something to do`, async () => {
  const { list } = await open(key), of = async (who: string) => (await list(who)).map((o) => o.status);
  assert.ok((await of('dispatcher')).some((s) => s === 'IN_REVIEW' || s === 'ON_HOLD')); assert.ok((await of('charity')).includes('OFFERED')); assert.ok((await of('volunteer')).includes('ACCEPTED'));
  assert.ok((await list('donor', 'closed')).some((o) => o.status === 'RECEIVED'));
});
test('nothing leaves the kitchen before a dispatcher approves, whoever asks', async () => {
  const { call, step } = await open();
  let o = (await call('donor', 'POST', 'v1/offers', { clientKey: 'key-12345', message: '30 plain sourdough loaves, baked at 6 this morning, wrapped', photos: [] })).offer;
  assert.equal(o.approval, null); assert.notEqual(o.status, 'OFFERED');
  const facts = { packaged: true, packagingDamaged: false, leftUnattended: false, servedBefore: false, homeMade: false, spoilage: [], needsChilling: false, allergens: ['gluten_wheat'] };
  const stated = await step('donor', o, { type: 'confirmFacts', lines: o.draftLines.map((l: LineFacts) => ({ ...l, ...facts })) }); o = stated.offer; assert.equal(o.status, 'IN_REVIEW');
  for (const [who, cmd] of [['donor', { type: 'approve' }], ['donor', { type: 'claim' }], ['dispatcher', { type: 'handover', code: '0000', counts: { l1: 30 }, spoilage: [], packagingDamaged: false }]] as const) { const r = await step(who, o, cmd); assert.equal(r.status, 409, cmd.type); assert.equal(r.offer.approval, null); }
  for (const who of ['charity', 'volunteer']) assert.equal((await step(who, o, { type: 'claim' })).status, 404, `${who} cannot even see it`);
  assert.equal((await step('dispatcher', o, { type: 'override' })).status, 400);
  assert.equal((await step('dispatcher', o, { type: 'approve', override: true })).status, 400);
  o = (await step('dispatcher', o, { type: 'approve' })).offer; assert.equal(o.status, 'OFFERED'); assert.equal(o.approval!.dispatcherId, 'dispatcher');
});
test('a whole run, and a wrong code is counted', async () => {
  const { list, step, call } = await open(); let o = (await list('volunteer')).find((x) => x.status === 'ACCEPTED')!;
  o = (await step('volunteer', o, { type: 'claim' })).offer; const code = (await call<{ code: string }>('donor', 'GET', `v1/offers/${o.id}/handover-code`)).code, hand = { type: 'handover', counts: o.charity!.quantities, spoilage: [], packagingDamaged: false };
  const wrong = await step('volunteer', o, { ...hand, code: code === '1234' ? '4321' : '1234' }); assert.equal(wrong.error, 'wrong_code'); assert.equal(wrong.offer.handover!.attempts, 1);
  o = (await step('volunteer', o, { ...hand, code })).offer; assert.equal(o.status, 'PICKED_UP');
  const second = (await call<{ code: string }>('charity', 'GET', `v1/offers/${o.id}/arrival-code`)).code; assert.match(second, /^\d{4}$/); assert.notEqual(second, code);
  assert.equal((await call('volunteer', 'GET', `v1/offers/${o.id}/arrival-code`)).status, 404, 'the volunteer has to ask at the door');
  const bad = await step('volunteer', o, { type: 'arrive', code }); assert.equal(bad.error, 'wrong_code'); assert.equal(bad.offer.arrivalCode!.attempts, 1);
  o = (await step('volunteer', o, { type: 'arrive', code: second })).offer; assert.equal(o.arrival!.how, 'code');
  const n = o.handover!.counts!['l1']!; assert.equal((await step('charity', o, { type: 'receive', result: 'received', lines: { l1: { received: n - 1 } } })).error, 'finding_required');
  o = (await step('charity', o, { type: 'receive', result: 'received', lines: { l1: { received: n - 1, reason: 'damaged' } } })).offer; assert.equal(o.status, 'RECEIVED'); assert.deepEqual(o.receipt!.lines!['l1'], { received: n - 1, refused: 1, reason: 'damaged' });
});
const pickedUp = async () => {
  const x = await open(); let o = (await x.list('volunteer')).find((y) => y.status === 'ACCEPTED')!;
  o = (await x.step('volunteer', o, { type: 'claim' })).offer; const { code } = await x.call<{ code: string }>('donor', 'GET', `v1/offers/${o.id}/handover-code`);
  return { ...x, o: (await x.step('volunteer', o, { type: 'handover', code, counts: o.charity!.quantities, spoilage: [], packagingDamaged: false })).offer };
};
test('without the volunteer the destination states the time, between the pickup and now', async () => {
  const { step, o } = await pickedUp(), n = o.handover!.counts!['l1']!, sign = { type: 'receive', result: 'received', lines: { l1: { received: n } } };
  assert.equal((await step('charity', o, { ...sign, arrivedAt: new Date(Date.parse(o.handover!.at!) - 60_000).toISOString() })).error, 'time_not_valid');
  const done = await step('charity', o, { ...sign, arrivedAt: o.handover!.at! }); assert.equal(done.offer.status, 'RECEIVED'); assert.equal(done.offer.arrival!.how, 'stated');
});
test('the old way of signing still works, and a dispatcher can make a new arrival code', async () => {
  const { step, call, o } = await pickedUp(), code = async () => (await call<{ code: string }>('charity', 'GET', `v1/offers/${o.id}/arrival-code`)).code;
  assert.equal((await step('charity', o, { type: 'reissueArrivalCode' })).status, 409); await code(); assert.equal((await step('dispatcher', o, { type: 'reissueArrivalCode' })).status, 200); assert.match(await code(), /^\d{4}$/);
  assert.equal((await step('charity', o, { type: 'receive', result: 'received' })).offer.status, 'RECEIVED');
});
test('a note waits for the person whose turn it is, and is read once', async () => {
  const { call, step } = await open(), box = async (who: string) => call<{ unread: number; notes: { id: string; kind: string; offer: string; read: boolean }[] }>(who, 'GET', 'v1/inbox');
  const first = await box('charity'); assert.equal(first.unread, 1); assert.equal(first.notes[0]!.kind, 'answer'); assert.match(first.notes[0]!.id, /^\d+$/); assert.ok((await box('donor')).notes.every((n) => n.offer !== first.notes[0]!.offer));
  const read = await call<{ unread: number }>('charity', 'POST', 'v1/inbox/read', { ids: [first.notes[0]!.id] }); assert.equal(read.unread, 0);
  const { offer } = await call('charity', 'GET', `v1/offers/${first.notes[0]!.offer}`); await step('charity', offer, { type: 'charityRespond', answer: 'accept_all' }); assert.equal((await box('charity')).notes.length, 0); assert.ok((await box('volunteer')).notes.some((n) => n.offer === offer.id && !n.read));
});
test('a question is not an offer, and the same key twice is one offer', async () => {
  const { call } = await open(), say = (message: string) => call('donor', 'POST', 'v1/offers', { clientKey: 'same-key-1', message, photos: [] });
  assert.equal((await say('What time do you close today?')).offer, null); const a = await say('12 plain rolls, baked at 7am today'), b = await say('12 plain rolls, baked at 7am today'); assert.equal(a.offer.id, b.offer.id);
});
