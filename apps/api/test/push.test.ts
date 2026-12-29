import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createDecipheriv, createECDH, hkdfSync, randomBytes, randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Gateway, MemoryQuotaStore, MockProvider } from '@frd/ai';
import { withScope, type DbScope } from '@frd/db';
import { JUDGES, type Command } from '@frd/domain';
import { freshDb, type Db } from '../../../packages/db/test/helpers.ts';
import { createApp, makePractice, seedDemo, type App, type AppOptions } from '../src/index.ts';

/** A push service on this computer stands in for every real one. Nothing leaves it. */
const NOON = Date.parse('2026-12-23T12:00:00Z'), MIN = 60_000, PASSWORD = 'demo-password', CITY: Record<string, string> = { eg: 'alexandria', gb: 'london', eg2: 'smouha' }, WAIT = 400;
let db: Db, app: App, other: App, plain: App, base: string, off: string, fake: Server, fakeAt: string, clock = NOON, answer: (path: string) => number | 'silent' = () => 201; const tokens = new Map<string, string>(), servers: Server[] = [];
interface Got { path: string; headers: Record<string, unknown>; body: Buffer } let got: Got[] = [];
const listen = async (s: Server) => { s.listen(0, '127.0.0.1'); await new Promise((r) => s.once('listening', r)); servers.push(s); return `http://127.0.0.1:${(s.address() as AddressInfo).port}`; };
before(async () => {
  fake = createServer(async (req, res) => { const parts: Buffer[] = []; for await (const p of req) parts.push(p as Buffer); got.push({ path: req.url!, headers: req.headers, body: Buffer.concat(parts) }); const a = answer(req.url!); if (a !== 'silent') res.writeHead(a, a === 307 ? { location: '/elsewhere' } : {}).end(); });
  fakeAt = await listen(fake); db = await freshDb({ plain: true }); const root = new URL(db.url), su = new URL(process.env['FRD_ADMIN_DATABASE_URL']!); root.username = su.username; root.password = su.password;
  const { default: pg } = await import('pg'), owner = new pg.Pool({ connectionString: root.toString(), max: 1 }); await seedDemo(owner, PASSWORD); await owner.end(); await makePractice(db.owner, 'GB');
  const make = (push?: AppOptions['push']) => createApp({ pools: db, secret: 's'.repeat(40), now: () => clock, ...(push ? { push } : {}), gateway: new Gateway({ providers: [new MockProvider()], cache: null, clock: () => clock, quota: new MemoryQuotaStore({ maxCallsPerDay: 0, maxMicroUsdPerDay: 0 }) }) });
  const push = { key: Buffer.alloc(32, 7).toString('base64url'), contact: 'https://stillwarm.example', waitMs: WAIT, reach: (u: URL, init: RequestInit) => fetch(`${fakeAt}/${u.hostname}${u.pathname}`, init) };
  app = make(push); other = make(push); plain = make(); base = await listen(app); off = await listen(plain);
});
after(async () => { await app.stop(); for (const s of servers) { s.closeAllConnections(); s.close(); } await db.close(); });
beforeEach(async () => { clock += 24 * 60 * MIN; got = []; answer = () => 201; await db.owner.query('DELETE FROM push_devices'); });
const call = async (method: string, path: string, token: string | null, body?: unknown, at = base) => { const r = await fetch(at + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }); return { status: r.status, body: (await r.json()) as any }; };
const signIn = async (login: string, password = PASSWORD, branch = CITY[login.split('-').at(-1)!]) => { const r = await call('POST', '/v1/sessions', null, { branch, login, password }); assert.equal(r.status, 201, login); return r.body.token as string; };
const day = new Map<string, number>(); // a session ends after eight hours of the made-up clock
const as = async (login: string) => { if (day.get(login) !== clock) { tokens.set(login, await signIn(login)); day.set(login, clock); } return tokens.get(login)!; };
const good = async (login: string, id: string, c: { type: string; [k: string]: unknown }) => { const seen = (await db.owner.query<{ v: number }>('SELECT facts_version::int AS v FROM offers WHERE id = $1', [id])).rows[0]!.v, r = await call('POST', `/v1/offers/${id}/commands`, await as(login), { ...c, ...(JUDGES.includes(c.type as Command['type']) ? { seen } : {}) }); assert.equal(r.status, 200, `${c.type}: ${JSON.stringify(r.body)}`); };
const browserOf = (name: string, host = 'fcm.googleapis.com') => { const key = createECDH('prime256v1'), auth = randomBytes(16); key.generateKeys(); return { key, auth, path: `/${host}/${name}`, body: { endpoint: `https://${host}/${name}`, keys: { p256dh: key.getPublicKey('base64url'), auth: auth.toString('base64url') }, lang: 'en' } }; };
const add = async (login: string, name: string, host?: string) => { const b = browserOf(name, host); assert.equal((await call('POST', '/v1/me/push', await as(login), b.body)).status, 201); return b; };
function read(b: ReturnType<typeof browserOf>, sealed: Buffer): string {
  const theirs = sealed.subarray(21, 86), d = (k: Buffer, s: Buffer, i: Buffer | string, n: number) => Buffer.from(hkdfSync('sha256', k, s, i, n)), ikm = d(b.key.computeSecret(theirs), b.auth, Buffer.concat([Buffer.from('WebPush: info\0'), b.key.getPublicKey(), theirs]), 32), salt = sealed.subarray(0, 16);
  const c = createDecipheriv('aes-128-gcm', d(ikm, salt, 'Content-Encoding: aes128gcm\0', 16), d(ikm, salt, 'Content-Encoding: nonce\0', 12)); c.setAuthTag(sealed.subarray(-16)); const x = Buffer.concat([c.update(sealed.subarray(86, -16)), c.final()]); return x.subarray(0, x.lastIndexOf(2)).toString();
}
/** An offer that waits for the dispatchers. */
const waiting = async () => { const c = await call('POST', '/v1/offers', await as('donor-eg'), { clientKey: randomUUID(), message: '10 plain rolls, baked at 6am today, wrapped', photos: [] }), id = c.body.offer.id as string; await good('donor-eg', id, { type: 'confirmFacts', lines: c.body.offer.draftLines.map((l: object) => ({ ...l, bakedAt: new Date(clock - 6 * 60 * MIN).toISOString(), allergens: ['gluten_wheat'], packaged: true, packagingDamaged: false, leftUnattended: false, servedBefore: false, homeMade: false, spoilage: [], needsChilling: false })) }); return id; };
const note = async (id: string, login: string) => (await db.owner.query<{ state: string; tries: number }>('SELECT n.state, n.tries FROM notifications n JOIN people p ON p.id = n.person_id WHERE n.offer_id = $1 AND p.login = $2 ORDER BY n.id DESC LIMIT 1', [id, login])).rows[0];
const count = async () => (await db.owner.query('SELECT 1 FROM push_devices')).rowCount;

test('without the keys nothing is offered, the routes are not there and nothing is sent', async () => {
  const t = await as('dispatcher-eg'), b = browserOf('a').body; assert.equal(plain.push, null); assert.equal((await call('GET', '/v1/me', t, undefined, off)).body.push, undefined);
  for (const [m, x] of [['POST', b], ['DELETE', { endpoint: b.endpoint }]] as const) assert.equal((await call(m, '/v1/me/push', t, x, off)).status, 404); assert.equal(await count(), 0);
  assert.equal((await call('GET', '/v1/me', t)).body.push, app.push!.publicKey);
});
test('each device of the right person gets the kind and the language, once, and nobody else gets anything', async () => {
  const a = await add('dispatcher-eg', 'a'), b = await add('dispatcher-eg', 'b', 'web.push.apple.com'); await add('dispatcher-gb', 'far'); await add('charity-eg', 'later'); await add('admin-eg2', 'branch');
  assert.equal(await app.push!.next(), null); const id = await waiting(); assert.notEqual(await app.push!.next(), null); assert.equal(await app.push!.round(), 1);
  assert.deepEqual(got.map((g) => g.path).sort(), [a.path, b.path].sort()); const mine = got.find((g) => g.path === a.path)!; assert.deepEqual(JSON.parse(read(a, mine.body)), { kind: 'approve', lang: 'en' }, 'and no id');
  assert.match(String(mine.headers['authorization']), /^vapid t=/); assert.equal(mine.headers['content-encoding'], 'aes128gcm'); assert.ok(Number(mine.headers['ttl']) > 0); assert.ok(!JSON.stringify(mine.headers).includes(id));
  assert.equal((await note(id, 'dispatcher-eg'))!.state, 'SENT'); assert.equal((await note(id, 'dispatcher2-eg'))!.state, 'PENDING', 'no device, no try'); assert.equal(await app.push!.next(), null, 'it may sleep'); assert.equal(await app.push!.round(), 0);
  got = []; await good('dispatcher-eg', id, { type: 'approve' }); await app.push!.round(); assert.deepEqual(got.map((g) => g.path), ['/fcm.googleapis.com/later']); assert.equal((await call('GET', '/v1/inbox', await as('charity-eg'))).body.notes[0].kind, 'answer', 'it is still in the inbox');
});
test('a note is not sent once the offer has moved on, once it was read, or when it is older than the device', async () => {
  const early = await waiting(); clock += 1000; await add('dispatcher-eg', 'a'); clock += 1000; assert.equal(await app.push!.round(), 0); assert.equal((await note(early, 'dispatcher-eg'))!.tries, 0);
  const moved = await waiting(); await good('dispatcher2-eg', moved, { type: 'approve' }); assert.equal(await app.push!.round(), 0);
  await waiting(); const t = await as('dispatcher-eg'), ids = (await call('GET', '/v1/inbox', t)).body.notes.map((n: { id: string }) => n.id); await call('POST', '/v1/inbox/read', t, { ids }); assert.equal(await app.push!.next(), null); assert.equal(await app.push!.round(), 0); assert.equal(got.length, 0);
});
test('two senders at once never send one note twice', async () => {
  await add('dispatcher-eg', 'a'); await add('dispatcher2-eg', 'b'); for (let i = 0; i < 6; i++) await waiting();
  const n = await Promise.all([app, other, app, other].map((x) => x.push!.round())); assert.equal(n.reduce((x, y) => x + y), 12); assert.equal(got.length, 12);
});
test('a failure is tried five times in all, later each time, and only on the device that missed it', async () => {
  await add('dispatcher-eg', 'fine'); await add('dispatcher-eg', 'broken'); answer = (p) => (p.endsWith('broken') ? 503 : 201); const id = await waiting(), waits: number[] = [];
  for (let i = 0; i < 5; i++) { assert.equal(await app.push!.round(), 1, `try ${i + 1}`); assert.equal(await app.push!.round(), 0, 'not again at once'); const next = await app.push!.next(); if (next === null) break; waits.push((next - clock) / MIN); clock = next; }
  assert.deepEqual(waits, [1, 5, 30, 120]); assert.equal(got.filter((g) => g.path.endsWith('broken')).length, 5); assert.equal(got.filter((g) => g.path.endsWith('fine')).length, 1); assert.deepEqual(await note(id, 'dispatcher-eg'), { state: 'SENT', tries: 5 }); clock += 24 * 60 * MIN; assert.equal(await app.push!.round(), 0);
});
test('a device that is gone is dropped, a redirect is not followed, and a saved address is checked again', async () => {
  await add('dispatcher-eg', 'gone'); answer = () => 410; const id = await waiting(); await app.push!.round(); assert.equal(await count(), 0); assert.equal((await note(id, 'dispatcher-eg'))!.state, 'FAILED'); assert.equal(await app.push!.next(), null);
  await add('dispatcher-eg', 'moved'); answer = () => 307; got = []; await waiting(); await app.push!.round(); assert.equal(got.length, 1, 'it was not followed'); assert.equal(await count(), 1);
  await db.owner.query("UPDATE push_devices SET endpoint = 'https://127.0.0.1/inside'"); await waiting(); got = []; await app.push!.round(); assert.equal(got.length, 0); assert.equal(await count(), 0);
});
test('a push service that never answers holds up neither an offer nor the timer of the food, and gives way after its time', async () => {
  await add('dispatcher-eg', 'a'); answer = () => 'silent'; await app.start(); const id = await waiting(); for (let i = 0; i < 100 && got.length === 0; i++) await new Promise((r) => setTimeout(r, 5)); assert.equal(got.length, 1, 'the save woke the sender');
  let ended = false; const during = app.push!.timer.stop().then(() => { ended = true; }); await app.sweep(); assert.equal((await call('GET', '/v1/inbox', await as('dispatcher2-eg'))).status, 200); assert.equal(ended, false, 'it still waits for the push service');
  await during; assert.deepEqual(await note(id, 'dispatcher-eg'), { state: 'PENDING', tries: 1 }); await app.timer.stop(); await good('dispatcher2-eg', id, { type: 'approve' });
});
test('only a known push service with real keys is saved, five devices at most, and an applicant has none', async () => {
  const t = await as('dispatcher-eg'), ok = browserOf('x').body, bad = [{ ...ok, endpoint: 'https://127.0.0.1/a' }, { ...ok, endpoint: 'http://fcm.googleapis.com/a' }, { ...ok, endpoint: 'https://fcm.googleapis.com.evil.example/a' }, { ...ok, lang: 'de' }, { ...ok, keys: { ...ok.keys, auth: 'x' } }, { ...ok, keys: { ...ok.keys, p256dh: Buffer.alloc(65, 4).toString('base64url') } }, { ...ok, person: 'x' }, { endpoint: ok.endpoint }, null, []];
  for (const b of bad) assert.equal((await call('POST', '/v1/me/push', t, b)).status, 400, JSON.stringify(b)); assert.equal((await call('POST', '/v1/me/push', null, ok)).status, 401); assert.equal((await call('DELETE', '/v1/me/push', t, {})).status, 400); assert.equal(await count(), 0);
  for (let i = 0; i < 7; i++) { clock += 1000; await add('dispatcher-eg', `d${i}`); } assert.deepEqual((await db.owner.query<{ e: string }>("SELECT right(endpoint, 2) AS e FROM push_devices ORDER BY 1")).rows.map((r) => r.e), ['d2', 'd3', 'd4', 'd5', 'd6']);
  const login = `r-${randomUUID().slice(0, 8)}`; await call('POST', '/v1/join', null, { area: 'alexandria', wants: 'volunteer', name: 'Invented Rider', login, password: 'bread before seven' }); assert.equal((await call('POST', '/v1/me/push', await signIn(login, 'bread before seven', 'alexandria'), ok)).status, 403);
});
test('a person sees and removes only their own devices, and the keys are not readable', async () => {
  const b = await add('dispatcher-eg', 'a'), scopeOf = async (login: string): Promise<DbScope> => { const p = (await db.owner.query('SELECT * FROM people WHERE login = $1', [login])).rows[0]; return { tenantId: p.tenant_id, regionId: p.region_id, countryCode: p.country_code, orgPath: p.org_path, userId: p.id }; };
  for (const l of ['dispatcher2-eg', 'charity-eg', 'admin-eg', 'admin-eg2', 'dispatcher-gb']) {
    assert.equal((await call('DELETE', '/v1/me/push', await as(l), { endpoint: b.body.endpoint })).status, 200); const s = await scopeOf(l);
    assert.equal(await withScope(db.app, s, async (c) => (await c.query('SELECT id FROM push_devices')).rowCount), 0, l); assert.equal(await withScope(db.app, s, async (c) => (await c.query('DELETE FROM push_devices')).rowCount), 0, l); assert.equal(await count(), 1, l);
  }
  const mine = await scopeOf('dispatcher-eg'); assert.equal(await withScope(db.app, mine, async (c) => (await c.query('SELECT id FROM push_devices')).rowCount), 1);
  for (const sql of ['SELECT auth FROM push_devices', 'UPDATE push_devices SET at = now()', "INSERT INTO push_devices (endpoint) VALUES ('https://x')", 'SELECT * FROM take_push(now(), 1)']) await assert.rejects(withScope(db.app, mine, (c) => c.query(sql)), /permission denied/, sql);
  for (const p of [db.timer, db.ai, db.rules, db.audit]) for (const t of ['push_devices', 'notifications', 'people']) await assert.rejects(p.query(`SELECT 1 FROM ${t}`), /permission denied/, t); await assert.rejects(db.ai.query('SELECT * FROM take_push(now(), 1)'), /permission denied/);
  assert.equal((await call('DELETE', '/v1/me/push', await as('dispatcher-eg'), { endpoint: b.body.endpoint })).status, 200); assert.equal(await count(), 0);
});
test('a shared browser belongs to the last person who asked, and a new password or a closed account ends every device', async () => {
  const b = browserOf('shared').body; for (const l of ['dispatcher-eg', 'dispatcher2-eg']) assert.equal((await call('POST', '/v1/me/push', await as(l), b)).status, 201); assert.equal(await count(), 1); await waiting(); await app.push!.round(); assert.equal(got.length, 1);
  assert.equal((await db.owner.query("SELECT 1 FROM push_devices d JOIN people p ON p.id = d.person_id WHERE p.login = 'dispatcher2-eg'")).rowCount, 1);
  const id = (await db.owner.query("SELECT id FROM people WHERE login = 'volunteer2-eg'")).rows[0].id as string, path = `/v1/admin/people/${id}`, admin = await as('admin-eg');
  await add('volunteer2-eg', 'v'); assert.equal((await call('PATCH', path, admin, { closed: true })).status, 200); assert.equal(await count(), 1); assert.equal((await call('PATCH', path, admin, { closed: false })).status, 200);
  day.delete('volunteer2-eg'); await add('volunteer2-eg', 'v'); assert.equal((await call('POST', `${path}/password`, admin)).status, 200); assert.equal(await count(), 1);
});
test('a made-up partner never gets a push, even with a device in the table', async () => {
  const p = (await db.owner.query("SELECT * FROM people WHERE made_up AND role = 'dispatcher'")).rows[0], s = { tenantId: p.tenant_id, regionId: p.region_id, countryCode: p.country_code, orgPath: p.org_path, userId: p.id }, b = browserOf('robot');
  assert.equal(await withScope(db.app, s, async (c) => (await c.query('SELECT save_push_device($1, $2, $3, $4, $5) AS ok', [b.body.endpoint, b.key.getPublicKey(), b.auth, 'en', new Date(0)])).rows[0].ok), false);
  await db.owner.query("INSERT INTO push_devices (person_id, tenant_id, region_id, country_code, endpoint, p256dh, auth, lang, at) VALUES ($1, $2, $3, $4, $5, $6, $7, 'en', '2020-01-01')", [p.id, p.tenant_id, p.region_id, p.country_code, b.body.endpoint, b.key.getPublicKey(), b.auth]);
  await db.owner.query("INSERT INTO notifications (tenant_id, region_id, country_code, person_id, kind, application_id, at) SELECT $1, $2, $3, $4, 'joining', person_id, now() FROM applications LIMIT 1", [p.tenant_id, p.region_id, p.country_code, p.id]);
  assert.equal(await app.push!.next(), null); assert.equal(await app.push!.round(), 0); assert.equal(got.length, 0);
});
