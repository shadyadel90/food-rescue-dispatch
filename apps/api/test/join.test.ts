import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { Gateway, MemoryQuotaStore, MockProvider } from '@frd/ai';
import { CARD_IDS, TRAINING } from '@frd/domain';
import { freshDb, type Db } from '../../../packages/db/test/helpers.ts';
import { createApp, seedDemo, type App } from '../src/index.ts';

const NOW = Date.parse('2026-12-23T14:00:00Z'), PASSWORD = 'demo-password', OWN = 'bread before seven';
let db: Db, app: App, base: string, close: () => void, clock = NOW; const tokens = new Map<string, string>();
before(async () => {
  db = await freshDb(); await seedDemo(db.owner, PASSWORD);
  app = createApp({ pools: db, secret: 's'.repeat(40), now: () => clock, gateway: new Gateway({ providers: [new MockProvider()], cache: null, clock: () => clock, quota: new MemoryQuotaStore({ maxCallsPerDay: 0, maxMicroUsdPerDay: 0 }) }) });
  const s = app.listen(0, '127.0.0.1'); await new Promise((r) => s.once('listening', r)); base = `http://127.0.0.1:${(s.address() as AddressInfo).port}`; close = () => s.close();
});
after(async () => { close(); await db.close(); });
const call = async (method: string, path: string, token: string | null, body?: unknown) => { const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }); return { status: r.status, body: await r.json() as any }; };
const inn = async (branch: string, login: string, password = PASSWORD) => (await call('POST', '/v1/sessions', null, { branch, login, password })).body.token as string;
const CITY: Record<string, string> = { eg: 'alexandria', eg2: 'smouha', gb: 'london' };
const as = async (login: string) => { if (!tokens.has(login)) tokens.set(login, await inn(CITY[login.split('-').at(-1)!]!, login)); return tokens.get(login)!; };
const form = (o: object = {}) => ({ area: 'london', wants: 'volunteer', name: 'Invented Rider', login: `r-${randomUUID().slice(0, 8)}`, password: OWN, ...o });
/** Uses up a try, so each test moves the clock on. */
const applied = async (o: object = {}) => { clock += 16 * 60_000; const f = form(o), r = await call('POST', '/v1/join', null, f); assert.equal(r.status, 201, JSON.stringify(r.body)); return { ...f, token: await inn(f.area, f.login, OWN), id: (await db.owner.query<{ id: string }>('SELECT id FROM people WHERE login = $1', [f.login])).rows[0]!.id }; };
const RIGHT = { code: 1, warmth: 0, road: 2, spoiled: 1, wrong: 0 }, answers = (o: object = {}) => ({ version: TRAINING.version, answers: { ...RIGHT, ...o } });
const NOTE = { type: 'restaurant', name: 'Invented Kitchen', where: 'By the canal' }, NEW = { type: 'restaurant', name: 'Invented Kitchen', lat: 51.53, lng: -0.06, accepts: [], opens: null, closes: null, nonprofit: null };

test('an applicant can read their application and the cards, and is refused everything else', async () => {
  const { token, id } = await applied(), offer = randomUUID(); tokens.clear();
  const me = await call('GET', '/v1/me', token); assert.equal(me.status, 200); assert.deepEqual(Object.keys(me.body).sort(), ['country', 'id', 'mustChange', 'name', 'now', 'role']); assert.equal(me.body.role, 'applicant');
  const mine = (await call('GET', '/v1/me/application', token)).body.application; assert.deepEqual([mine.area, mine.wants, mine.state, mine.place], ['london', 'volunteer', 'waiting', null]);
  const t = (await call('GET', '/v1/me/training', token)).body; assert.equal(t.passed, false); assert.equal(t.training.cards.length, 5);
  for (const [m, p] of [['GET', '/v1/offers'], ['GET', '/v1/offers?state=closed'], ['POST', '/v1/offers'], ['GET', `/v1/offers/${offer}`], ['POST', `/v1/offers/${offer}/commands`], ['GET', `/v1/offers/${offer}/audit`], ['GET', `/v1/offers/${offer}/handover-code`], ['GET', `/v1/offers/${offer}/destinations`], ['POST', `/v1/offers/${offer}/served`], ['GET', '/v1/totals'], ['GET', '/v1/offers.csv'], ['GET', '/v1/quota'], ['GET', '/v1/policy-pack'],
    ['GET', '/v1/admin/people'], ['PATCH', `/v1/admin/people/${id}`], ['GET', '/v1/admin/branches'], ['GET', '/v1/admin/places'], ['GET', '/v1/admin/log'], ['GET', '/v1/admin/applications'], ['POST', `/v1/admin/applications/${id}`], ['POST', '/v1/admin/branches/gb.london.hackney/joining']] as const)
    assert.equal((await call(m, p, token, m === 'GET' ? undefined : { decision: 'approve' })).status, 403, `${m} ${p}`);
});
test('a volunteer needs the quiz first, a wrong answer names its card, and only an admin of the area approves', async () => {
  const p = await applied(), yes = { decision: 'approve' }, at = `/v1/admin/applications/${p.id}`, boss = await as('admin-gb');
  assert.equal((await call('POST', at, boss, yes)).body.error, 'training_needed');
  assert.deepEqual((await call('POST', '/v1/me/training', p.token, answers({ road: 0, wrong: 2 }))).body, { passed: false, wrong: ['road', 'wrong'] }); assert.deepEqual((await call('POST', '/v1/me/training', p.token, { version: TRAINING.version, answers: {} })).body.wrong, [...CARD_IDS]);
  assert.equal((await call('POST', at, boss, yes)).body.error, 'training_needed', 'a failed quiz keeps nothing');
  assert.equal((await call('POST', '/v1/me/training', p.token, { ...answers(), version: '1' })).body.error, 'training_changed'); assert.equal((await call('POST', '/v1/me/training', p.token, { ...answers(), passed: true })).status, 400);
  assert.deepEqual((await call('POST', '/v1/me/training', p.token, answers())).body, { passed: true, wrong: [] }); assert.equal((await call('POST', '/v1/me/training', p.token, answers())).status, 200, 'twice is fine');
  const seen = (await call('GET', '/v1/admin/applications', boss)).body.applications.find((x: { id: string }) => x.id === p.id); assert.deepEqual([seen.name, seen.trained, seen.state], ['Invented Rider', true, 'waiting']);
  for (const l of ['dispatcher-gb', 'volunteer-gb', 'donor-gb', 'charity-gb']) { assert.equal((await call('POST', at, await as(l), yes)).status, 403, l); assert.equal((await call('GET', '/v1/admin/applications', await as(l))).status, 403, l); }
  for (const l of ['admin-eg', 'admin-eg2']) { assert.equal((await call('POST', at, await as(l), yes)).status, 404, l); assert.deepEqual((await call('GET', '/v1/admin/applications', await as(l))).body.applications, []); }
  assert.equal((await call('PATCH', `/v1/admin/people/${p.id}`, boss, { role: 'volunteer' })).status, 404, 'no way round the approval'); assert.ok(!(await call('GET', '/v1/admin/people', boss)).body.people.some((x: { id: string }) => x.id === p.id), 'the phones do not know this role');
  assert.equal((await call('POST', at, boss, yes)).status, 200); assert.equal((await call('GET', '/v1/me', p.token)).status, 401, 'the old session ended'); assert.equal((await call('POST', at, boss, yes)).body.error, 'already_decided');
  const now = await inn('london', p.login, OWN); assert.equal((await call('GET', '/v1/me', now)).body.role, 'volunteer'); assert.equal((await call('GET', '/v1/offers', now)).status, 200); assert.equal((await call('GET', '/v1/me/training', now)).body.passed, true);
});
test('a volunteer from before keeps working, and is shown the cards', async () => {
  const t = await as('volunteer-gb'); assert.equal((await call('GET', '/v1/offers', t)).status, 200); assert.equal((await call('GET', '/v1/me/training', t)).body.passed, false); assert.equal((await call('POST', '/v1/me/training', t, answers())).body.passed, true); assert.equal((await call('GET', '/v1/me/training', t)).body.passed, true);
  for (const l of ['donor-gb', 'dispatcher-gb', 'admin-gb']) assert.equal((await call('GET', '/v1/me/training', await as(l))).status, 403, l);
});
test('a place comes in with its first person: a new one, or one that is already on the map', async () => {
  const boss = await as('admin-gb'), places = async () => (await call('GET', '/v1/admin/places', boss)).body.places as { id: string; name: string; kind: string }[], before = (await places()).length;
  const a = await applied({ wants: 'source', place: NOTE }), at = `/v1/admin/applications/${a.id}`;
  assert.equal((await call('POST', at, boss, { decision: 'approve' })).body.error, 'place_wrong'); assert.equal((await call('POST', at, boss, { decision: 'approve', place: { ...NEW, type: 'charity', closes: '20:00' } })).body.error, 'place_wrong');
  assert.equal((await call('POST', at, boss, { decision: 'approve', place: { ...NEW, lat: 200 } })).status, 400); assert.equal((await call('POST', at, await as('admin-eg'), { decision: 'approve', place: NEW })).status, 404); assert.equal((await places()).length, before, 'nothing is left behind');
  assert.equal((await call('POST', at, boss, { decision: 'approve', place: NEW })).status, 200); const made = (await places()).find((x) => x.name === 'Invented Kitchen')!; assert.equal(made.kind, 'donor');
  assert.equal((await call('POST', at, boss, { decision: 'approve', place: NEW })).body.error, 'already_decided'); assert.equal((await places()).length, before + 1, 'approved twice makes one place');
  const me = (await call('GET', '/v1/me', await inn('london', a.login, OWN))).body; assert.deepEqual([me.role, me.place.donor], ['donor', 'Invented Kitchen']);
  const b = await applied({ wants: 'destination', place: { ...NOTE, type: 'charity' } }), pantry = (await places()).find((x) => x.kind === 'receiver')!;
  assert.equal((await call('POST', `/v1/admin/applications/${b.id}`, boss, { decision: 'approve', placeId: made.id })).body.error, 'place_wrong', 'the other side'); assert.equal((await call('POST', `/v1/admin/applications/${b.id}`, boss, { decision: 'approve', placeId: pantry.id })).status, 200);
  assert.equal((await call('GET', '/v1/me', await inn('london', b.login, OWN))).body.role, 'charity');
});
test('a refusal gives a reason from a list, and the applicant reads it', async () => {
  const p = await applied(), boss = await as('admin-gb'), at = `/v1/admin/applications/${p.id}`;
  for (const bad of [{ decision: 'refuse' }, { decision: 'refuse', reason: 'we do not like you' }, { decision: 'maybe' }, { decision: 'approve', role: 'admin' }]) assert.equal((await call('POST', at, boss, bad)).status, 400, JSON.stringify(bad));
  assert.equal((await call('POST', at, boss, { decision: 'refuse', reason: 'not_needed' })).status, 200); const mine = (await call('GET', '/v1/me/application', p.token)).body.application; assert.deepEqual([mine.state, mine.reason], ['refused', 'not_needed']); assert.equal((await call('GET', '/v1/offers', p.token)).status, 403);
  assert.ok((await call('GET', '/v1/admin/log', boss)).body.entries.some((e: { action: string; delta: { person: string } }) => e.action === 'application_refused' && e.delta.person === p.id));
});
test('the form takes no role, no short password and no closed area', async () => {
  clock += 16 * 60_000; const people = async () => (await db.owner.query<{ n: number }>('SELECT count(*)::int AS n FROM people')).rows[0]!.n, before = await people(), send = (o: object) => call('POST', '/v1/join', null, form(o));
  for (const bad of [{ role: 'admin' }, { wants: 'admin' }, { wants: 'dispatcher' }, { password: 'too short' }, { login: 'no spaces here' }, { name: '  ' }, { wants: 'source' }, { place: NOTE }, { wants: 'destination', place: NOTE }, { wants: 'source', place: { ...NOTE, lat: 1 } }]) assert.equal((await send(bad)).status, 400, JSON.stringify(bad));
  const boss = await as('admin-gb'); assert.equal((await call('POST', '/v1/admin/branches/gb.london.hackney/joining', await as('admin-eg'), { open: false })).status, 404); assert.equal((await call('POST', '/v1/admin/branches/gb.london.hackney/joining', boss, { open: false })).status, 200);
  try { assert.ok(!(await call('GET', '/v1/join/areas', null)).body.areas.some((x: { code: string }) => x.code === 'london')); for (const area of ['london', 'nowhere']) assert.equal((await send({ area })).body.error, 'area_not_open'); }
  finally { await call('POST', '/v1/admin/branches/gb.london.hackney/joining', boss, { open: true }); }
  assert.equal(await people(), before);
});
test('a login that is taken gets an answer that names nobody', async () => {
  clock += 16 * 60_000; const r = await call('POST', '/v1/join', null, form({ login: 'Donor-GB' })); assert.equal(r.status, 409); assert.deepEqual(r.body, { error: 'login_taken' }); assert.equal(await inn('london', 'donor-gb', OWN), undefined, 'and changes nothing');
});
test('tries sent together do not pass the limit, and never close the sign-in or another area', async () => {
  clock += 16 * 60_000; const all = await Promise.all(Array.from({ length: 23 }, () => call('POST', '/v1/join', null, form({ login: 'donor-gb' })))), count = (s: number) => all.filter((r) => r.status === s).length;
  assert.equal(count(409), 20, JSON.stringify(all.map((r) => r.status))); assert.equal(count(429), 3); assert.equal((await call('POST', '/v1/join', null, form())).status, 429, 'another login wins no more');
  assert.equal((await call('POST', '/v1/join', null, form({ area: 'berlin' }))).status, 201); assert.ok(await inn('london', 'donor-gb')); clock += 16 * 60_000; assert.equal((await call('POST', '/v1/join', null, form())).status, 201);
});
