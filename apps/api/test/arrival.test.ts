import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { Gateway, MemoryQuotaStore, MockProvider } from '@frd/ai';
import { JUDGES, type Command } from '@frd/domain';
import { freshDb, type Db } from '../../../packages/db/test/helpers.ts';
import { createApp, seedDemo, type App } from '../src/index.ts';

const NOON = Date.parse('2026-12-23T12:00:00Z'), PASSWORD = 'demo-password', CITY: Record<string, string> = { eg: 'alexandria', gb: 'london', us: 'austin' };
let db: Db, app: App, base: string, close: () => void, clock = NOON; const tokens = new Map<string, string>();
before(async () => {
  db = await freshDb(); await seedDemo(db.owner, PASSWORD); const none = () => new MemoryQuotaStore({ maxCallsPerDay: 0, maxMicroUsdPerDay: 0 });
  app = createApp({ pools: db, secret: 's'.repeat(40), now: () => clock, gateway: new Gateway({ providers: [new MockProvider()], cache: null, clock: () => clock, quota: none() }) });
  const s = app.listen(0, '127.0.0.1'); await new Promise((r) => s.once('listening', r)); base = `http://127.0.0.1:${(s.address() as AddressInfo).port}`; close = () => s.close();
});
after(async () => { close(); await db.close(); });
const call = async (method: string, path: string, token: string | null, body?: unknown) => { const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }); return { status: r.status, body: (r.headers.get('content-type')!.includes('json') ? await r.json() : await r.text()) as any }; };
const as = async (login: string) => { if (!tokens.has(login)) { const r = await call('POST', '/v1/sessions', null, { branch: CITY[login.split('-').at(-1)!], login, password: PASSWORD }); assert.equal(r.status, 201, login); tokens.set(login, r.body.token); } return tokens.get(login)!; };
const get = async (login: string, path: string) => call('GET', path, await as(login));
const cmd = async (login: string, id: string, c: { type: string; [k: string]: unknown }) => call('POST', `/v1/offers/${id}/commands`, await as(login), { ...c, ...(JUDGES.includes(c.type as Command['type']) ? { seen: (await db.owner.query<{ v: number }>('SELECT facts_version::int AS v FROM offers WHERE id = $1', [id])).rows[0]!.v } : {}) });
const good = async (login: string, id: string, c: { type: string; [k: string]: unknown }) => { const r = await cmd(login, id, c); assert.equal(r.status, 200, `${c.type}: ${JSON.stringify(r.body)}`); return r.body.offer; };
const state = async (id: string) => (await db.owner.query<{ state: any }>('SELECT state FROM offers WHERE id = $1', [id])).rows[0]!.state;
const code = async (login: string, id: string) => (await get(login, `/v1/offers/${id}/arrival-code`)).body.code as string;
const iso = (minutes: number) => new Date(NOON + minutes * 60_000).toISOString();
/** Twenty loaves and ten cold meals, with the volunteer at noon. */
const onTheWay = async (cc = 'gb'): Promise<string> => {
  clock = NOON; const c = await call('POST', '/v1/offers', await as(`donor-${cc}`), { clientKey: randomUUID(), message: '20 plain loaves, baked at 6am today, wrapped', photos: [] }), id = c.body.offer.id as string, bread = { ...c.body.offer.draftLines[0], allergens: ['gluten_wheat'], packaged: true, packagingDamaged: false, leftUnattended: false, servedBefore: false, homeMade: false, spoilage: [], needsChilling: false };
  const meal = { ...bread, lineId: 'l2', itemCode: 'cooked_meal', quantity: 10, allergens: [], keptAs: 'chilled', tempC: 4, tempAt: iso(0), minutesOut: 0, printedDate: { kind: 'use_by', date: '2026-12-25' }, bakedAt: '2026-12-23T07:00:00.000Z' };
  const o = await good(`donor-${cc}`, id, { type: 'confirmFacts', lines: [bread, meal] }); assert.equal(o.status, 'IN_REVIEW', JSON.stringify(o.ruleReport.results.filter((x: any) => x.outcome !== 'PASS')));
  await good(`dispatcher-${cc}`, id, { type: 'approve' }); await good(`charity-${cc}`, id, { type: 'charityRespond', answer: 'accept_all' }); await good(`volunteer-${cc}`, id, { type: 'claim' });
  await good(`volunteer-${cc}`, id, { type: 'handover', code: (await get(`donor-${cc}`, `/v1/offers/${id}/handover-code`)).body.code, counts: { l1: 20, l2: 10 }, spoilage: [], packagingDamaged: false }); return id;
};

test('late soup is refused and the bread beside it is received, in the answers, the trail, the totals and the spreadsheet', async () => {
  const id = await onTheWay(); clock = NOON + 300 * 60_000;
  const o = await good('volunteer-gb', id, { type: 'arrive', code: await code('charity-gb', id) }); assert.equal(o.status, 'PICKED_UP'); assert.equal(o.arrival.at, iso(300)); assert.deepEqual(o.arrival.report.lines.map((l: any) => l.decision), ['ALLOW', 'BLOCK']); assert.deepEqual(o.arrival.report.results[0].params, { minutes: 300, limit: 240 });
  for (const c of [{ type: 'receive', result: 'received' }, { type: 'receive', result: 'received', lines: { l1: { received: 20 }, l2: { received: 10 } } }]) { const r = await cmd('charity-gb', id, c); assert.deepEqual([r.status, r.body.error, r.body.detail.lines], [409, 'rules_not_allow', ['l2']]); }
  assert.equal((await state(id)).status, 'PICKED_UP');
  const done = await good('charity-gb', id, { type: 'receive', result: 'received', lines: { l1: { received: 18, reason: 'missing' }, l2: { received: 0 } } }); assert.equal(done.status, 'RECEIVED');
  assert.deepEqual(done.receipt.lines, { l1: { received: 18, refused: 2, reason: 'missing' }, l2: { received: 0, refused: 10, reason: 'rules' } });
  const { entries } = (await get('dispatcher-gb', `/v1/offers/${id}/audit`)).body, last = entries.at(-1); assert.deepEqual([last.action, last.delta.arrivedAt, last.delta.how, last.delta.received, last.delta.refusedLines], ['receipt_confirmed', iso(300), 'code', { l1: 18, l2: 0 }, ['l2']]);
  assert.ok(entries.some((e: any) => e.action === 'attempt_refused' && e.delta.refused === 'rules_not_allow')); assert.ok((await get('dispatcher-gb', '/v1/totals')).body.totals.some((t: any) => t.status === 'RECEIVED' && t.n === 1), 'it counts as received');
  const [head, ...rows] = ((await get('dispatcher-gb', '/v1/offers.csv')).body as string).trim().split(/\r?\n/), at = (r: string, k: string) => r.split(',')[head!.replace('\uFEFF', '').split(',').indexOf(k)]!.replace(/"/g, ''); const mine = rows.filter((r) => r.includes(id));
  assert.deepEqual(mine.map((r) => ['line', 'received', 'refused', 'refused_because', 'arrived_at'].map((k) => at(r, k))), [['l1', '18', '2', 'missing', iso(300)], ['l2', '0', '10', 'rules', iso(300)]]);
});
test('only the destination of the offer reads the code, until it has been used', async () => {
  const id = await onTheWay(), path = `/v1/offers/${id}/arrival-code`; clock = NOON + 20 * 60_000;
  for (const [who, status] of [['volunteer-gb', 403], ['dispatcher-gb', 403], ['donor-gb', 403], ['admin-gb', 403], ['charity-us', 404], ['volunteer2-gb', 404]] as const) { const r = await get(who, path); assert.equal(r.status, status, who); assert.equal(r.body.code, undefined); }
  const secret = await code('charity-gb', id); assert.match(secret, /^\d{4}$/); const kept = (await state(id)).arrivalCode.hash;
  for (const who of ['volunteer-gb', 'charity-gb', 'dispatcher-gb', 'donor-gb']) { const r = await get(who, `/v1/offers/${id}?lang=en`), text = JSON.stringify(r.body); assert.ok(!text.includes(kept) && !/hash/i.test(text) && !text.includes(`"${secret}"`), who); assert.deepEqual(r.body.offer.arrivalCode, { attempts: 0, locked: false }); }
  assert.equal((await cmd('volunteer2-gb', id, { type: 'arrive', code: secret })).status, 403); assert.equal((await cmd('charity-gb', id, { type: 'arrive', code: secret })).status, 403); assert.equal((await cmd('volunteer-us', id, { type: 'arrive', code: secret })).status, 404);
  await good('volunteer-gb', id, { type: 'arrive', code: secret }); assert.equal((await get('charity-gb', path)).status, 409);
});
test('a place next door cannot read the code, sign, or see that the food arrived', async () => {
  clock = NOON; const c = await call('POST', '/v1/offers', await as('donor-eg'), { clientKey: randomUUID(), message: '10 plain rolls, baked at 6am today, wrapped', photos: [] }), id = c.body.offer.id as string;
  await good('donor-eg', id, { type: 'confirmFacts', lines: c.body.offer.draftLines.map((l: object) => ({ ...l, allergens: ['gluten_wheat'], packaged: true, packagingDamaged: false, leftUnattended: false, servedBefore: false, homeMade: false, spoilage: [], needsChilling: false })) });
  await good('dispatcher-eg', id, { type: 'approve' }); await good('charity-eg', id, { type: 'charityRespond', answer: 'accept_all' }); await good('volunteer-eg', id, { type: 'claim' }); await good('volunteer-eg', id, { type: 'handover', code: (await get('donor-eg', `/v1/offers/${id}/handover-code`)).body.code, counts: { l1: 10 }, spoilage: [], packagingDamaged: false });
  for (const who of ['kitchen-eg', 'fridge-eg', 'restaurant-eg']) { assert.equal((await get(who, `/v1/offers/${id}/arrival-code`)).status, 404, who); assert.equal((await cmd(who, id, { type: 'receive', result: 'received' })).status, 404, who); }
  assert.equal(await code('charity-eg', id).then((x) => x.length), 4);
});
test('five wrong codes lock the arrival, the code of the pickup is not the code of the arrival, and a new one works', async () => {
  const id = await onTheWay(); clock = NOON + 15 * 60_000; const right = await code('charity-gb', id), tries = ['0001', '0002', '0003', '0004', '0005', '0006'].filter((x) => x !== right).slice(0, 5);
  for (const [i, x] of tries.entries()) { const r = await cmd('volunteer-gb', id, { type: 'arrive', code: x }); assert.deepEqual([r.status, r.body.error, r.body.detail.attemptsLeft], [409, i < 4 ? 'wrong_code' : 'handover_locked', 4 - i]); }
  assert.equal((await cmd('volunteer-gb', id, { type: 'arrive', code: right })).body.error, 'handover_locked'); assert.equal((await cmd('volunteer-gb', id, { type: 'reissueArrivalCode' })).status, 403);
  await good('dispatcher-gb', id, { type: 'reissueArrivalCode' }); assert.equal((await good('volunteer-gb', id, { type: 'arrive', code: await code('charity-gb', id) })).arrival.how, 'code');
  for (let i = 0; i < 3; i++) { const x = await state(await onTheWay()); assert.notEqual(x.arrivalCode.hash.split('.')[0], x.handover.codeHash.split('.')[0]); assert.equal((await cmd('volunteer-gb', x.id, { type: 'arrive', code: '12345' })).body.error, 'wrong_code'); }
});
test('a stated time before the pickup or after now is refused, and saves nothing', async () => {
  const id = await onTheWay(), before = JSON.stringify(await state(id)); clock = NOON + 300 * 60_000; const sign = (more: object) => cmd('charity-gb', id, { type: 'receive', result: 'received', ...more });
  for (const arrivedAt of [iso(-1), iso(301)]) assert.deepEqual([(await sign({ arrivedAt })).body.error], ['time_not_valid']);
  for (const bad of [{ arrivedAt: 'noon' }, { arrivedAt: 5 }, { lines: 'all' }, { lines: { l1: 20 } }, { lines: { l1: { received: 20, reason: 'it smells of the sea' }, l2: { received: 10 } } }, { lines: { l1: { received: 2.5 } } }, { lines: { __proto__x: { received: 1 } } }, { override: true }]) assert.equal((await sign(bad)).status, 400, JSON.stringify(bad));
  assert.equal(JSON.stringify(await state(id)), before); assert.equal((await db.owner.query('SELECT 1 FROM arrival_results WHERE offer_id = $1', [id])).rowCount, 0);
  const o = (await sign({ arrivedAt: iso(20) })).body.offer; assert.equal(o.status, 'RECEIVED'); assert.deepEqual([o.arrival.how, o.arrival.at], ['stated', iso(20)]); assert.equal((await db.owner.query('SELECT 1 FROM arrival_results WHERE offer_id = $1', [id])).rowCount, 1);
});
test('an app from before signs with no time, and is judged at that moment', async () => {
  const sign = { type: 'receive', result: 'received' }, soon = await onTheWay('us'); clock = NOON + 40 * 60_000; assert.equal((await good('charity-us', soon, sign)).arrival.how, 'signed');
  const late = await onTheWay('us'); clock = NOON + 60 * 60_000; assert.equal((await cmd('charity-us', late, sign)).body.error, 'rules_not_allow'); const no = await good('charity-us', late, { ...sign, result: 'rejected' }); assert.equal(no.status, 'REJECTED'); assert.equal(no.receipt.lines.l2.reason, 'rules'); assert.equal(no.receipt.lines.l1.reason, null);
});
test('a client cannot bring its own arrival code, and a save that breaks half way can be tried again', async () => {
  const id = await onTheWay(); clock = NOON + 20 * 60_000; assert.equal((await cmd('volunteer-gb', id, { type: 'handover', code: '1234', counts: { l1: 1 }, spoilage: [], packagingDamaged: false, arrivalHash: 'mine' })).status, 400); assert.equal((await cmd('dispatcher-gb', id, { type: 'reissueArrivalCode', codeHash: 'mine' })).status, 400);
  const x = await code('charity-gb', id); await db.owner.query("ALTER TABLE offer_events ADD CONSTRAINT broken CHECK (type <> 'arrived') NOT VALID"); assert.equal((await cmd('volunteer-gb', id, { type: 'arrive', code: x })).status, 500); await db.owner.query('ALTER TABLE offer_events DROP CONSTRAINT broken');
  assert.equal((await state(id)).arrival, undefined); await good('volunteer-gb', id, { type: 'arrive', code: x }); await good('charity-gb', id, { type: 'receive', result: 'received' });
});
