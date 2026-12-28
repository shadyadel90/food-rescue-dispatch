import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { Gateway, MemoryQuotaStore, MockProvider } from '@frd/ai';
import { JUDGES, type Command } from '@frd/domain';
import { freshDb, type Db } from '../../../packages/db/test/helpers.ts';
import { createApp, seedDemo, type App } from '../src/index.ts';

const NOON = Date.parse('2026-12-23T12:00:00Z'), PASSWORD = 'demo-password', CITY: Record<string, string> = { eg: 'alexandria', gb: 'london', us: 'austin', eg2: 'smouha' };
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
type N = { id: string; kind: string; offer: string | null; request: string | null; at: string; read: boolean };
const EG = ['donor', 'restaurant', 'charity', 'kitchen', 'fridge', 'dispatcher', 'dispatcher2', 'volunteer', 'volunteer2', 'admin'].map((x) => `${x}-eg`), FAR = ['dispatcher-gb', 'volunteer-gb', 'charity-gb', 'admin-eg2'];
const inbox = async (login: string) => { const r = await get(login, '/v1/inbox'); assert.equal(r.status, 200, login); return r.body as { unread: number; notes: N[] }; };
/** Who has a note about this offer now, and which. */
const heard = async (id: string) => { const all: Record<string, string> = {}; for (const l of [...EG, ...FAR]) { const mine = (await inbox(l)).notes.filter((n) => n.offer === id); if (mine.length > 0) all[l] = mine.map((n) => n.kind).join(' '); } return all; };
const rows = async (id: string) => (await db.owner.query<{ n: number }>('SELECT count(*)::int AS n FROM notifications WHERE offer_id = $1', [id])).rows[0]!.n;
const written = async (login = 'donor-eg', message = '10 plain rolls, baked at 6am today, wrapped') => { const c = await call('POST', '/v1/offers', await as(login), { clientKey: randomUUID(), message, photos: [] }); return { id: c.body.offer.id as string, lines: c.body.offer.draftLines.map((l: object) => ({ ...l, allergens: ['gluten_wheat'], packaged: true, packagingDamaged: false, leftUnattended: false, servedBefore: false, homeMade: false, spoilage: [], needsChilling: false })) }; };
const DISPATCHERS = (kind: string) => ({ 'dispatcher-eg': kind, 'dispatcher2-eg': kind });

test('each step leaves one note for whoever acts next, takes back the ones before it, and tells nobody else', async () => {
  clock = NOON; const { id, lines } = await written(); assert.deepEqual(await heard(id), {});
  await good('donor-eg', id, { type: 'confirmFacts', lines }); assert.deepEqual(await heard(id), DISPATCHERS('approve'));
  await good('dispatcher-eg', id, { type: 'approve' }); assert.deepEqual(await heard(id), { 'charity-eg': 'answer' });
  await good('charity-eg', id, { type: 'charityRespond', answer: 'accept_all' }); assert.deepEqual(await heard(id), { 'volunteer-eg': 'run', 'volunteer2-eg': 'run' });
  await good('volunteer-eg', id, { type: 'claim' }); assert.deepEqual(await heard(id), { 'donor-eg': 'handover' });
  await good('volunteer-eg', id, { type: 'releaseClaim' }); assert.deepEqual(await heard(id), { 'volunteer2-eg': 'run' }, 'whoever gave it back knows');
  await good('volunteer2-eg', id, { type: 'claim' }); const code = (await get('donor-eg', `/v1/offers/${id}/handover-code`)).body.code as string, bad = ['0001', '0002', '0003', '0004', '0005', '0006'].filter((x) => x !== code).slice(0, 5);
  const door = (x: string) => ({ type: 'handover', code: x, counts: { l1: 10 }, spoilage: [], packagingDamaged: false });
  for (const [i, x] of bad.entries()) { await cmd('volunteer2-eg', id, door(x)); assert.deepEqual(await heard(id), { 'donor-eg': 'handover', ...(i === 4 ? DISPATCHERS('look') : {}) }, `try ${i + 1}`); }
  await good('dispatcher-eg', id, { type: 'reissueCode' }); assert.deepEqual(await heard(id), { 'donor-eg': 'handover' });
  await good('volunteer2-eg', id, door((await get('donor-eg', `/v1/offers/${id}/handover-code`)).body.code)); assert.deepEqual(await heard(id), { 'charity-eg': 'receive' });
  clock = NOON + 121 * 60_000; await app.sweep(); assert.deepEqual(await heard(id), { 'charity-eg': 'receive', ...DISPATCHERS('receipt') }); const n = await rows(id); await app.sweep(); assert.equal(await rows(id), n, 'the timer came twice');
  await good('charity-eg', id, { type: 'receive', result: 'received', arrivedAt: new Date(NOON + 20 * 60_000).toISOString() }); assert.deepEqual(await heard(id), {});
});
test('a step that is tried twice or sent twice at once leaves one note, and a save that fails leaves none', async () => {
  clock = NOON; const { id, lines } = await written(); await good('donor-eg', id, { type: 'confirmFacts', lines }); assert.equal(await rows(id), 2);
  const both = await Promise.all([cmd('dispatcher-eg', id, { type: 'approve' }), cmd('dispatcher2-eg', id, { type: 'approve' })]); assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]); assert.equal(await rows(id), 3);
  assert.equal((await cmd('dispatcher-eg', id, { type: 'approve' })).status, 409); assert.equal(await rows(id), 3);
  const events = async () => (await db.owner.query('SELECT 1 FROM offer_events WHERE offer_id = $1', [id])).rowCount, was = await events();
  await db.owner.query("CREATE FUNCTION fail_late() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'made to fail'; END $$"); await db.owner.query('CREATE TRIGGER zz_fail AFTER UPDATE ON offers FOR EACH ROW EXECUTE FUNCTION fail_late()');
  try { assert.equal((await cmd('charity-eg', id, { type: 'charityRespond', answer: 'accept_all' })).status, 500); } finally { await db.owner.query('DROP TRIGGER zz_fail ON offers'); }
  assert.deepEqual([await rows(id), await events()], [3, was]); assert.deepEqual(await heard(id), { 'charity-eg': 'answer' });
});
test('a "no" goes back to the dispatchers, and the place that said it hears no more', async () => {
  clock = NOON; const { id, lines } = await written(); await good('donor-eg', id, { type: 'confirmFacts', lines }); await good('dispatcher-eg', id, { type: 'approve' });
  await good('charity-eg', id, { type: 'charityRespond', answer: 'decline' }); const now = await heard(id); assert.equal(now['charity-eg'], undefined); assert.deepEqual(Object.keys(now), ['dispatcher-eg', 'dispatcher2-eg']);
});
test('a dispatcher who stated the facts may not approve and gets no note, until a colleague states them', async () => {
  clock = NOON; const { id, lines } = await written(); await good('dispatcher-eg', id, { type: 'confirmFacts', lines }); assert.deepEqual(await heard(id), { 'dispatcher2-eg': 'approve' });
  await good('dispatcher2-eg', id, { type: 'confirmFacts', lines }); assert.deepEqual(await heard(id), { 'dispatcher-eg': 'approve' });
});
test('after a "no", a dispatcher who stated the facts or settled a doubt still gets no note, because they may not approve', async () => {
  clock = NOON; const back = async (id: string) => { await good('dispatcher2-eg', id, { type: 'approve' }); await good('charity-eg', id, { type: 'charityRespond', answer: 'decline' }); return (await db.owner.query<{ login: string }>("SELECT p.login FROM notifications n JOIN people p ON p.id = n.person_id WHERE n.offer_id = $1 AND n.state <> 'SUPPRESSED' ORDER BY 1", [id])).rows.map((r) => r.login); };
  const a = await written(); await good('dispatcher-eg', a.id, { type: 'confirmFacts', lines: a.lines }); assert.deepEqual(await back(a.id), ['dispatcher2-eg']);
  const b = await written('donor-eg', '10 rolls with cream, baked at 6am today, wrapped'); const o = await good('donor-eg', b.id, { type: 'confirmFacts', lines: b.lines.map((l: object) => ({ ...l, fillings: [] })) }); assert.equal(o.status, 'ON_HOLD'); assert.deepEqual(await heard(b.id), DISPATCHERS('look'));
  for (const w of o.warnings.filter((x: any) => x.resolvedBy === null)) await good('dispatcher-eg', b.id, { type: 'resolveWarning', warningId: w.id, finding: 'not_present' }); assert.deepEqual(await heard(b.id), { 'dispatcher2-eg': 'approve' }); assert.deepEqual(await back(b.id), ['dispatcher2-eg']);
});
test('somebody who was closed or removed gets no note', async () => {
  clock = NOON; await db.owner.query("UPDATE people SET closed_at = now() WHERE login = 'dispatcher2-eg'"); const { id, lines } = await written();
  try { await good('donor-eg', id, { type: 'confirmFacts', lines }); assert.equal(await rows(id), 1); } finally { await db.owner.query("UPDATE people SET closed_at = NULL WHERE login = 'dispatcher2-eg'"); tokens.delete('dispatcher2-eg'); }
});
test('a person marks their own notes as read, one or several, and nobody marks them for them', async () => {
  clock = NOON; const { id, lines } = await written(); await good('donor-eg', id, { type: 'confirmFacts', lines }); const mine = await inbox('dispatcher-eg'), n = mine.notes.find((x) => x.offer === id)!; assert.equal(n.read, false); assert.ok(mine.unread > 0);
  const mark = async (login: string, body: unknown) => call('POST', '/v1/inbox/read', await as(login), body), read = async () => (await inbox('dispatcher-eg')).notes.find((x) => x.id === n.id)!.read;
  for (const l of ['dispatcher2-eg', 'donor-eg', 'admin-eg', 'admin-eg2', 'dispatcher-gb']) { assert.equal((await mark(l, { ids: [n.id] })).status, 200); assert.equal(await read(), false, l); }
  for (const bad of [{}, { ids: [] }, { ids: 'all' }, { ids: ['x'] }, { ids: [1] }, { ids: [n.id], person: 'x' }, { ids: Array(51).fill('1') }, null]) assert.equal((await mark('dispatcher-eg', bad)).status, 400, JSON.stringify(bad));
  const after = await mark('dispatcher-eg', { ids: [n.id] }); assert.equal(after.body.unread, mine.unread - 1); assert.equal(await read(), true); assert.equal((await mark('dispatcher-eg', { ids: [n.id] })).body.unread, mine.unread - 1, 'twice is fine');
  assert.equal((await call('GET', '/v1/inbox', null)).status, 401); assert.deepEqual(Object.keys(n).sort(), ['at', 'id', 'kind', 'offer', 'read', 'request']); assert.doesNotMatch(JSON.stringify(mine), /Demo |roll|bak/i);
});
test('a request to join is a note for the admins of that area until one decides, and never for the applicant', async () => {
  clock = NOON; const login = `r-${randomUUID().slice(0, 8)}`, own = 'bread before seven', sent = await call('POST', '/v1/join', null, { area: 'alexandria', wants: 'volunteer', name: 'Invented Rider', login, password: own }); assert.equal(sent.status, 201);
  const id = (await db.owner.query<{ id: string }>('SELECT id FROM people WHERE login = $1', [login])).rows[0]!.id, asks = async (l: string) => (await inbox(l)).notes.filter((n) => n.request === id).map((n) => n.kind);
  assert.deepEqual(await asks('admin-eg'), ['joining']); for (const l of ['admin-eg2', 'dispatcher-eg', 'volunteer-eg', 'dispatcher-gb']) assert.deepEqual(await asks(l), [], l); assert.equal((await db.owner.query('SELECT 1 FROM notifications WHERE application_id = $1', [id])).rowCount, 1);
  const token = (await call('POST', '/v1/sessions', null, { branch: 'alexandria', login, password: own })).body.token; assert.equal((await call('GET', '/v1/inbox', token)).status, 403);
  assert.equal((await call('POST', `/v1/admin/applications/${id}`, await as('admin-eg'), { decision: 'refuse', reason: 'not_needed' })).status, 200); assert.deepEqual(await asks('admin-eg'), []);
});
test('the timer deletes old notes', async () => {
  await db.owner.query("UPDATE notifications SET delete_after = now() WHERE kind = 'run'"); await app.sweep(); assert.equal((await db.owner.query("SELECT 1 FROM notifications WHERE kind = 'run'")).rowCount, 0); assert.ok((await db.owner.query('SELECT 1 FROM notifications')).rowCount! > 0);
});
