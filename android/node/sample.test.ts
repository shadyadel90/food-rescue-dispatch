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
  o = (await step('volunteer', o, { ...hand, code })).offer; assert.equal(o.status, 'PICKED_UP'); assert.equal((await step('charity', o, { type: 'receive', result: 'received' })).offer.status, 'RECEIVED');
});
test('a question is not an offer, and the same key twice is one offer', async () => {
  const { call } = await open(), say = (message: string) => call('donor', 'POST', 'v1/offers', { clientKey: 'same-key-1', message, photos: [] });
  assert.equal((await say('What time do you close today?')).offer, null); const a = await say('12 plain rolls, baked at 7am today'), b = await say('12 plain rolls, baked at 7am today'); assert.equal(a.offer.id, b.offer.id);
});
