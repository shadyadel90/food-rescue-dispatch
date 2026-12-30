import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { Gateway, MemoryQuotaStore, MockProvider } from '@frd/ai';
import { CLOSED } from '@frd/domain';
import { freshDb, type Db } from '../../../packages/db/test/helpers.ts';
import { createApp, sampleOffers, seedDemo, type App } from '../src/index.ts';
import type { Count, Operations } from '../src/overview.ts';

/** The sample week. The Egyptian organisation also has an area in Leeds, and admin-eg has the overview. */
const NOW = Date.parse('2026-12-23T14:00:00Z'), PASSWORD = 'demo-password', secret = 's'.repeat(40);
let db: Db, app: App, base: string, close: () => void, clock = NOW; const tokens = new Map<string, string>();
before(async () => {
  db = await freshDb(); const demo = await seedDemo(db.owner, PASSWORD); await sampleOffers({ owner: db.owner, pools: db, demo, secret, now: NOW, days: 4 });
  const none = () => new MemoryQuotaStore({ maxCallsPerDay: 0, maxMicroUsdPerDay: 0 });
  app = createApp({ pools: db, secret, now: () => clock, gateway: new Gateway({ providers: [new MockProvider()], cache: null, clock: () => clock, quota: none() }) });
  const s = app.listen(0, '127.0.0.1'); await new Promise((r) => s.once('listening', r)); base = `http://127.0.0.1:${(s.address() as AddressInfo).port}`; close = () => s.close();
});
after(async () => { close(); await db.close(); });
const call = async (method: string, path: string, token: string | null, body?: unknown) => { const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }); return { status: r.status, body: await r.json() as any }; };
const CITY: Record<string, string> = { eg: 'alexandria', eg2: 'smouha', gb: 'london', gb2: 'leeds', de: 'berlin', us: 'austin' };
const get = async (login: string, path: string) => { if (!tokens.has(login)) { const r = await call('POST', '/v1/sessions', null, { branch: CITY[login.split('-').at(-1)!], login, password: PASSWORD }); assert.equal(r.status, 201, login); tokens.set(login, r.body.token); } return call('GET', path, tokens.get(login)!); };
const now = async (login: string) => { const r = await get(login, '/v1/operations'); assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body as Operations; };

test('the overview adds up over two countries, and only the account with the right gets it', async () => {
  const r = await get('admin-eg', '/v1/overview?days=14'), rows = r.body.counts as Count[]; assert.equal(r.status, 200); assert.deepEqual([...new Set(rows.map((x) => `${x.country} ${x.area}`))], ['EG alexandria', 'GB leeds']);
  const org = "FROM offers WHERE counted AND tenant_id = (SELECT tenant_id FROM people WHERE login = 'admin-eg')", n = async (more = '') => (await db.owner.query<{ n: number }>(`SELECT count(*)::int AS n ${org} ${more}`)).rows[0]!.n, sum = (k: 'offers' | 'delivered' | 'served') => rows.reduce((a, x) => a + (x[k] ?? 0), 0);
  assert.equal(sum('offers'), await n()); assert.equal(sum('delivered'), await n("AND status = 'RECEIVED'")); assert.equal(sum('served'), 46); assert.doesNotMatch(JSON.stringify(r.body), /Demo |[0-9a-f]{8}-/, 'no person and no id');
  assert.equal((await get('admin-eg', '/v1/me')).body.overview, true);
  for (const l of ['dispatcher-eg', 'donor-eg', 'volunteer-eg', 'charity-eg', 'admin-eg2', 'admin-gb2', 'admin-gb']) { assert.equal((await get(l, '/v1/overview')).status, 403, l); assert.equal((await get(l, '/v1/me')).body.overview, undefined, l); }
  assert.equal((await call('GET', '/v1/overview', null)).status, 401); for (const bad of ['0', '93', '1.5', 'x']) assert.equal((await get('admin-eg', `/v1/overview?days=${bad}`)).status, 400, bad);
});
test('an area sees who has the food, who received it and what is late, and nothing of another area', async () => {
  const x = await now('dispatcher-eg'), rows = (await db.owner.query<{ id: string; status: string }>("SELECT id, status FROM offers WHERE org_path = 'eg.alexandria.sidi_gaber' AND counted")).rows, open = rows.filter((o) => !CLOSED.includes(o.status as 'RECEIVED'));
  assert.deepEqual(x.open.map((o) => o.id).sort(), open.map((o) => o.id).sort()); assert.equal(x.more, false); assert.ok(x.open.every((o) => o.area === 'alexandria'));
  const onTheWay = x.open.find((o) => o.status === 'PICKED_UP')!; assert.deepEqual([onTheWay.holder, onTheWay.person, onTheWay.late], ['volunteer', 'Demo volunteer', null]); assert.ok(x.open.filter((o) => o.status !== 'PICKED_UP').every((o) => o.holder === 'source' && o.person === null));
  assert.equal(x.received.length, 1); assert.ok(x.received[0]!.person!.startsWith('Demo ')); assert.ok(x.received[0]!.at > '2026-12-22T22:00:00.000Z' && x.received[0]!.at <= x.now);
  const london = new Set((await now('dispatcher-gb')).open.map((o) => o.id)); assert.ok(london.size > 0 && x.open.every((o) => !london.has(o.id))); assert.deepEqual([(await now('admin-eg2')).open, (await now('admin-eg2')).received], [[], []], 'another branch of the same region');
  assert.ok((await now('admin-gb2')).open.every((o) => !open.some((y) => y.id === o.id)), 'another country of the same organisation'); assert.equal((await now('admin-eg')).open.length, x.open.length, 'the overview opens no other area');
  for (const l of ['donor-eg', 'volunteer-eg', 'charity-eg']) assert.equal((await get(l, '/v1/operations')).status, 403, l);
});
test('a name that row security hides, or that was removed, is not shown', async () => {
  const who = "(SELECT id FROM people WHERE login = 'volunteer-eg')"; await db.owner.query(`UPDATE people SET org_path = 'eg.alexandria.smouha' WHERE id = ${who}`);
  const hidden = (await now('dispatcher-eg')).open.find((o) => o.status === 'PICKED_UP')!; assert.deepEqual([hidden.holder, hidden.person], ['volunteer', null]); assert.equal((await now('admin-eg')).open.find((o) => o.id === hidden.id)!.person, 'Demo volunteer', 'an admin of both branches');
  await db.owner.query(`UPDATE people SET org_path = 'eg.alexandria.sidi_gaber' WHERE id = ${who}`); const id = (await db.owner.query<{ id: string }>(`SELECT ${who} AS id`)).rows[0]!.id; await db.owner.query('UPDATE people SET anonymized_at = now() WHERE id = $1', [id]);
  assert.equal((await now('dispatcher-eg')).open.find((o) => o.id === hidden.id)!.person, null); await db.owner.query('UPDATE people SET anonymized_at = NULL WHERE id = $1', [id]);
});
test('what nobody signed for comes first and counts as waiting too long, and food at the door is with the destination', async () => {
  clock = NOW + 3 * 3_600_000; const x = await now('dispatcher-eg'), first = x.open[0]!; assert.equal(first.late !== null, true); assert.equal(x.open.find((o) => o.status === 'PICKED_UP')!.late, 'receipt');
  await app.sweep(); const run = (await now('dispatcher-eg')).open.find((o) => o.status === 'PICKED_UP')!; assert.equal(run.late, 'receipt', 'the timer has flagged it'); const waiting = ((await get('admin-eg', '/v1/overview')).body.counts as Count[]).reduce((n, c) => n + c.waiting, 0); assert.equal(waiting, (await now('admin-eg')).open.filter((o) => o.late).length); assert.ok(waiting > 0);
  const c = await db.owner.connect(); await c.query("SET session_replication_role = 'replica'"); await c.query(`UPDATE offers SET state = state || '{"arrival": {"at": "2026-12-23T15:00:00.000Z"}}' WHERE id = $1`, [run.id]); await c.query("SET session_replication_role = 'origin'"); c.release();
  const there = (await now('dispatcher-eg')).open.find((o) => o.id === run.id)!; assert.deepEqual([there.holder, there.since, there.person], ['destination', '2026-12-23T15:00:00.000Z', null]);
});
