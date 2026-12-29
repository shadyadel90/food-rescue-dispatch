import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import pg from 'pg';
import { Gateway, MemoryQuotaStore, MockProvider } from '@frd/ai';
import { TRAINING, type LineFacts, type Offer } from '@frd/domain';
import { withScope } from '@frd/db';
import { freshDb, seed, type Db } from '../../../packages/db/test/helpers.ts';
import { checkLogins, createApp, firstOrganisation, makePractice, type App } from '../src/index.ts';

/** Everything here runs on a database whose owner is an ordinary login, held by row security like on a hosted Postgres. `root` only looks and sets the scene. */
const NOON = Date.parse('2026-12-23T12:00:00Z'), OWN = 'bread before seven', FIRST = 'first password once', secret = 's'.repeat(40);
interface World { db: Db; app: App; root: pg.Pool; clock: number; base: string; asked: number; close(): Promise<unknown> }
async function world(country: string, at = NOON): Promise<World> {
  const db = await freshDb({ plain: true }), u = new URL(db.url); u.username = new URL(process.env['FRD_ADMIN_DATABASE_URL']!).username;
  const root = new pg.Pool({ connectionString: u.toString(), max: 2 }), w = { db, root, clock: at, asked: 0 } as World;
  assert.equal(await makePractice(db.owner, country), true);
  const paid = new Gateway({ providers: [new MockProvider()], cache: null, clock: () => w.clock, quota: new MemoryQuotaStore({ maxCallsPerDay: 0, maxMicroUsdPerDay: 0 }) });
  w.app = createApp({ pools: db, secret, now: () => w.clock, gateway: { extract: (...a) => { w.asked++; return paid.extract(...a); } } });
  await new Promise<void>((ok) => { w.app.listen(0, '127.0.0.1', ok); }); w.base = `http://127.0.0.1:${(w.app.address() as AddressInfo).port}`;
  w.close = async () => { w.app.closeAllConnections(); w.app.close(); await root.end(); await db.close(); };
  return w;
}
let w: World, boss: string;
before(async () => { w = await world('GB'); });
after(async () => { await w.close(); });
const call = async (x: World, method: string, path: string, token: string | null, body?: unknown) => { const r = await fetch(x.base + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }); return { status: r.status, body: await r.json() as any }; };
const inn = async (x: World, branch: string, login: string, password = OWN) => { const r = await call(x, 'POST', '/v1/sessions', null, { branch, login, password }); assert.equal(r.status, 201, JSON.stringify(r.body)); return r.body.token as string; };
const PLACE = { source: { type: 'bakery', name: 'Invented Oven', where: 'By the canal' }, destination: { type: 'charity', name: 'Invented Table', where: 'By the bridge' } };
/** Comes alone, asks to join the practice area and is in. */
async function join(x: World, wants: 'volunteer' | 'source' | 'destination') {
  x.clock += 16 * 60_000; const login = `v-${randomUUID().slice(0, 8)}`;
  assert.equal((await call(x, 'POST', '/v1/join', null, { area: 'practice', wants, name: 'Invented Visitor', login, password: OWN, ...(wants === 'volunteer' ? {} : { place: PLACE[wants] }) })).status, 201);
  let token = await inn(x, 'practice', login);
  if (wants === 'volunteer') {
    const me = (await call(x, 'GET', '/v1/me', token)).body; assert.equal(me.role, 'applicant', 'no training, no approval'); assert.ok(me.practice);
    assert.equal((await call(x, 'POST', '/v1/me/training', token, { version: TRAINING.version, answers: { code: 1, warmth: 0, road: 2, spoiled: 1, wrong: 0 } })).body.passed, true); token = await inn(x, 'practice', login);
  }
  const me = (await call(x, 'GET', '/v1/me', token)).body; assert.equal(me.role, { volunteer: 'volunteer', source: 'donor', destination: 'charity' }[wants]); assert.equal(me.practice.partners.length, 5); assert.equal(me.reader, 'offline');
  return { token, login, id: me.id as string, partners: me.practice.partners as string[] };
}
const later = async (x: World, seconds = 61) => { x.clock += seconds * 1000; return x.app.sweep(); };
const act = async (x: World, token: string, o: Offer, cmd: object, ok = 200) => { const r = await call(x, 'POST', `/v1/offers/${o.id}/commands`, token, { ...cmd, seen: o.factsVersion }); assert.equal(r.status, ok, JSON.stringify(r.body)); return r.body.offer as Offer & { told?: string }; };
const one = async (x: World, token: string, id: string) => (await call(x, 'GET', `/v1/offers/${id}`, token)).body.offer as Offer & { told?: string };
const open = async (x: World, token: string) => { const r = await call(x, 'GET', '/v1/offers', token); assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body.offers as Offer[]; };
/** Waits as a visitor does, until the offer is where they are asked. */
const until = async (x: World, token: string, id: string, status: string) => { for (let i = 0; i < 8; i++) { const o = await one(x, token, id); if (o.status === status) return o; await later(x); } assert.fail(`never ${status}: ${(await one(x, token, id)).status}`); };
const found = async (x: World, token: string, status: string) => { for (let i = 0; i < 8; i++) { const o = (await open(x, token)).find((o) => o.status === status); if (o) return one(x, token, o.id); await later(x); } return assert.fail(`no offer ${status}`); };
const facts = (o: Offer, more: Partial<LineFacts> = {}) => o.draftLines.map((l) => ({ ...l, unit: 'piece', quantity: 12, fillings: [], needsChilling: false, bakedAt: new Date(w.clock - 3 * 3_600_000).toISOString(), allergens: ['gluten_wheat'], packaged: true, packagingDamaged: false, leftUnattended: false, servedBefore: false, homeMade: false, spoilage: [], ...more }));

test('an ordinary owner sets up the first organisation once, and only the admin gets in with the first password', async () => {
  await checkLogins(w.db.owner);
  const first = { org: 'Invented Rescue', area: 'canal-side', country: 'GB', login: 'Boss', password: FIRST };
  for (const [bad, name] of [[{ password: 'short' }, 'ADMIN_PASSWORD'], [{ country: 'ZZ' }, 'COUNTRY'], [{ area: 'practice' }, 'AREA'], [{ country: 'US' }, 'TIME_ZONE'], [{ timeZone: 'Mars/Base' }, 'TIME_ZONE'], [{ login: '' }, 'ADMIN_LOGIN'], [{ org: ' ' }, 'ORG']] as const)
    await assert.rejects(firstOrganisation(w.db.owner, { ...first, ...bad }), (e: Error) => e.message.includes(`FRD_FIRST_${name}`) && !e.message.includes('short'));
  const both = await Promise.all([firstOrganisation(w.db.owner, first), firstOrganisation(w.db.owner, { ...first, org: 'Another' })]); assert.deepEqual(both.sort(), [false, true]); assert.equal(await firstOrganisation(w.db.owner, first), false); assert.equal(await makePractice(w.db.owner, 'GB'), false);
  assert.equal((await w.root.query('SELECT 1 FROM tenants')).rowCount, 2);
  const row = (await w.root.query("SELECT password_hash, must_change FROM people WHERE login = 'boss'")).rows; assert.equal(row.length, 1); assert.equal(row[0].must_change, true); assert.ok(!row[0].password_hash.includes(FIRST));
  const once = await inn(w, 'canal-side', 'boss', FIRST); assert.equal((await call(w, 'GET', '/v1/admin/people', once)).body.error, 'password_change_needed');
  assert.equal((await call(w, 'POST', '/v1/me/password', once, { old: FIRST, fresh: OWN })).status, 200); boss = await inn(w, 'canal-side', 'boss');
  const me = (await call(w, 'GET', '/v1/me', boss)).body; assert.equal(me.overview, true); assert.equal(me.practice, undefined);
});
test('somebody alone finishes a run as a volunteer, with the codes that the partners say at both doors', async () => {
  const v = await join(w, 'volunteer'); assert.equal((await open(w, v.token)).length, 0);
  let o = await found(w, v.token, 'ACCEPTED'); assert.equal(o.told, undefined, 'no code before the run is theirs');
  o = await act(w, v.token, o, { type: 'claim' }); assert.match(o.told!, /^\d{4}$/);
  const wrong = o.told === '0000' ? '1111' : '0000', door = { type: 'handover', counts: { ...o.charity!.quantities }, spoilage: [], packagingDamaged: false };
  assert.equal((await call(w, 'POST', `/v1/offers/${o.id}/commands`, v.token, { ...door, code: wrong })).body.error, 'wrong_code', 'the code is still asked for');
  o = await act(w, v.token, o, { ...door, code: o.told }); assert.equal(o.status, 'PICKED_UP'); w.clock += 10 * 60_000;
  o = await act(w, v.token, o, { type: 'arrive', code: (await one(w, v.token, o.id)).told }); await later(w); assert.equal((await one(w, v.token, o.id)).status, 'RECEIVED');
  const trail = (await w.root.query<{ action: string; actor_id: string; practice: string | null }>("SELECT action, actor_id, delta ->> 'practice' AS practice FROM audit_log WHERE offer_id = $1 AND actor_kind = 'human'", [o.id])).rows;
  assert.ok(trail.length >= 7); for (const e of trail) assert.equal(e.practice, v.partners.includes(e.actor_id) ? 'true' : null, e.action); assert.ok(trail.some((e) => e.actor_id === v.id));
  assert.ok((await w.root.query('SELECT 1 FROM notifications WHERE offer_id = $1', [o.id])).rowCount! >= 4, 'the notes were left');
});
test('somebody alone finishes a run as a source', async () => {
  const d = await join(w, 'source'), sent = await call(w, 'POST', '/v1/offers', d.token, { clientKey: randomUUID(), message: '12 plain rolls, wrapped', photos: [] }); assert.equal(sent.status, 201);
  await later(w, 300); assert.equal((await one(w, d.token, sent.body.offer.id)).confirmedBy, null, 'no partner states the facts of a visitor');
  let o = await act(w, d.token, sent.body.offer, { type: 'confirmFacts', lines: facts(sent.body.offer) }); assert.equal(o.status, 'IN_REVIEW');
  w.clock += 5000; await w.app.sweep(); assert.equal((await one(w, d.token, o.id)).status, 'IN_REVIEW', 'not at once');
  o = await until(w, d.token, o.id, 'CLAIMED'); assert.match((await call(w, 'GET', `/v1/offers/${o.id}/handover-code`, d.token)).body.code, /^\d{4}$/); await until(w, d.token, o.id, 'RECEIVED');
});
test('somebody alone finishes a run as a destination, and a partner leaves the answer to them for five minutes', async () => {
  const c = await join(w, 'destination'); await open(w, c.token); let o = await found(w, c.token, 'OFFERED');
  await later(w, 200); assert.equal((await one(w, c.token, o.id)).status, 'OFFERED');
  await act(w, c.token, o, { type: 'charityRespond', answer: 'accept_all' }); o = await until(w, c.token, o.id, 'PICKED_UP'); for (let i = 0; i < 3 && !(o = await one(w, c.token, o.id)).arrival; i++) await later(w);
  assert.equal((await act(w, c.token, o, { type: 'receive', result: 'received' })).status, 'RECEIVED');
  assert.equal((await call(w, 'POST', `/v1/offers/${o.id}/served`, c.token, { people: 9 })).status, 201);
});
test('the partners approve nothing that the rules hold or block', async () => {
  const d = await join(w, 'source');
  for (const [message, more, ends] of [['14 boxes of curry, chilled', { itemCode: 'cooked_meal', keptAs: 'chilled', tempC: 11, tempAt: new Date(w.clock).toISOString(), minutesOut: 0, needsChilling: true, printedDate: null }, 'BLOCKED'], ['12 plain rolls, wrapped', { allergens: null }, 'ON_HOLD']] as const) {
    const sent = await call(w, 'POST', '/v1/offers', d.token, { clientKey: randomUUID(), message, photos: [] }), o = await act(w, d.token, sent.body.offer, { type: 'confirmFacts', lines: facts(sent.body.offer, more as Partial<LineFacts>) });
    for (let i = 0; i < 10; i++) await later(w); const now = await one(w, d.token, o.id);
    assert.notEqual(now.ruleReport!.decision, 'ALLOW', message); assert.equal(now.status, ends); assert.equal((await w.root.query('SELECT 1 FROM approvals WHERE offer_id = $1', [o.id])).rowCount, 0);
  }
});
test('practice and real never meet: not in a list, a count or a table, and what a visitor writes goes to no paid reader', async () => {
  const v = await join(w, 'volunteer'); assert.equal(w.asked, 0);
  for (const p of ['/v1/offers', '/v1/offers?state=closed']) assert.deepEqual((await call(w, 'GET', p, boss)).body.offers, []);
  assert.deepEqual((await call(w, 'GET', '/v1/overview?days=30', boss)).body.counts, []); assert.deepEqual((await call(w, 'GET', '/v1/totals', boss)).body.totals, []); assert.deepEqual((await call(w, 'GET', '/v1/operations', boss)).body.open, []);
  assert.deepEqual((await call(w, 'GET', '/v1/admin/people', boss)).body.people.map((p: { login: string }) => p.login), ['boss']);
  assert.equal((await call(w, 'GET', '/v1/overview', v.token)).status, 403); assert.equal((await call(w, 'GET', '/v1/admin/people', v.token)).status, 403);
  assert.ok((await w.root.query('SELECT 1 FROM offers o JOIN parties p ON p.id IN (o.source_id, o.destination_id) WHERE p.tenant_id <> o.tenant_id')).rowCount === 0);
  const real = (await w.root.query("SELECT * FROM org_nodes WHERE NOT practice")).rows[0], q = (s: string, x: unknown[] = []) => w.db.owner.query(s, x), node = 'INSERT INTO org_nodes (tenant_id, region_id, country_code, path, name, practice) VALUES ($1,$2,$3,$4,$5,$6) RETURNING practice', person = "INSERT INTO people (id, tenant_id, region_id, country_code, org_path, role, display_name, made_up) VALUES ($1,$2,$3,$4,$5,'dispatcher','Invented',true)";
  await assert.rejects(q('UPDATE org_nodes SET practice = NOT practice'), /stays practice or real/); await assert.rejects(q(node, [real.tenant_id, real.region_id, 'GB', `${real.path}.x`, 'x', true]), /no practice area/);
  const play = (await w.root.query('SELECT * FROM org_nodes WHERE practice')).rows[0]; assert.equal((await q(node, [play.tenant_id, play.region_id, 'GB', 'gb.practice.x', 'x', false])).rows[0].practice, true, 'a branch of practice is practice');
  await assert.rejects(q(person, [randomUUID(), real.tenant_id, real.region_id, 'GB', real.path]), /only in practice/); await assert.rejects(q('UPDATE people SET made_up = false WHERE made_up'), /stays made up or real/); await assert.rejects(q("UPDATE people SET password_hash = 'x' WHERE made_up"), /made_up_never_signs_in/);
  const admin = (await w.root.query("SELECT * FROM people WHERE login = 'boss'")).rows[0], scope = { tenantId: admin.tenant_id, regionId: admin.region_id, countryCode: 'GB', orgPath: admin.org_path, userId: admin.id };
  await assert.rejects(withScope(w.db.app, scope, (c) => c.query(person, [randomUUID(), real.tenant_id, real.region_id, 'GB', real.path])), /permission denied/); await assert.rejects(withScope(w.db.app, scope, (c) => c.query('SELECT * FROM practice_areas()')), /permission denied/);
});
test('the overview is given and taken in the app by an admin who has it, and by nobody else', async () => {
  const add = async (login: string, role: string) => { const r = await call(w, 'POST', '/v1/admin/people', boss, { name: 'Invented Person', login, role, branch: 'gb.canal_side' }); assert.equal(r.status, 201, JSON.stringify(r.body)); const t = await inn(w, 'canal-side', login, r.body.password); assert.equal((await call(w, 'POST', '/v1/me/password', t, { old: r.body.password, fresh: OWN })).status, 200); return { id: r.body.id as string, token: await inn(w, 'canal-side', login) }; };
  const a = await add('second-admin', 'admin'), d = await add('desk', 'dispatcher'), give = (token: string, id: string, allowed: unknown = true) => call(w, 'POST', `/v1/admin/people/${id}/overview`, token, { allowed }), has = async (id: string, token = boss) => (await call(w, 'GET', '/v1/admin/people', token)).body.people.find((p: { id: string }) => p.id === id).overview;
  assert.equal((await give(a.token, d.id)).status, 403, 'an admin without it'); assert.equal((await give(a.token, a.id)).status, 403); assert.equal((await give(d.token, d.id)).status, 403); assert.equal(await has(d.id, a.token), undefined, 'and is not told who has it'); assert.equal(await has(d.id), false);
  assert.equal((await give(boss, d.id, 'yes')).status, 400); assert.equal((await give(boss, d.id)).status, 200); assert.equal(await has(d.id), true); assert.equal((await call(w, 'GET', '/v1/overview', d.token)).status, 200); assert.equal((await give(d.token, a.id)).status, 403, 'the form is for admins');
  const me = (await call(w, 'GET', '/v1/me', boss)).body.id; assert.equal((await give(boss, me, false)).body.error, 'own_account');
  const other = await seed({ ...w.db, owner: w.root }, { country: 'DE' }), visitor = (await w.root.query("SELECT id FROM people WHERE made_up AND role = 'dispatcher'")).rows[0].id; for (const id of [other.dispatcher, visitor, randomUUID()]) assert.equal((await give(boss, id)).status, 404, 'another organisation');
  assert.equal((await give(boss, d.id, false)).status, 200); assert.equal((await call(w, 'GET', '/v1/overview', d.token)).status, 403);
  const said = (await call(w, 'GET', '/v1/admin/log', boss)).body.entries.map((e: { action: string }) => e.action); assert.ok(said.includes('overview_given') && said.includes('overview_taken'));
});
test('with an ordinary owner the two deletes still delete, and its own rights stay small', async () => {
  const n = async (t: string) => (await w.root.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${t} WHERE delete_after <= now()`)).rows[0]!.n;
  for (const t of ['extractions', 'notifications']) { assert.ok((await w.root.query(`UPDATE ${t} SET delete_after = now() - interval '1 minute' WHERE id IN (SELECT id FROM ${t} LIMIT 3)`)).rowCount === 3); assert.equal(await n(t), 3); }
  await w.app.sweep(); for (const t of ['extractions', 'notifications']) assert.equal(await n(t), 0, t);
  assert.equal((await w.db.owner.query("UPDATE offers SET status = 'RECEIVED'")).rowCount, 0, 'of the food it only reads'); await assert.rejects(w.db.owner.query('INSERT INTO rule_results SELECT * FROM rule_results LIMIT 1'));
  // Not one of the new policies names a login of the services, and without a scope those still find nothing.
  const who = (await w.root.query<{ roles: string }>("SELECT DISTINCT roles::text AS roles FROM pg_policies WHERE policyname LIKE 'owner\\_%'")).rows.map((r) => r.roles); assert.deepEqual(who, [`{${new URL(w.db.url).username}}`]);
  for (const [role, tables] of [['app', ['offers', 'people', 'parties', 'served', 'notifications', 'applications', 'audit_log']], ['audit', ['audit_log', 'audit_heads']], ['ai', ['llm_costs']]] as const) for (const t of tables) assert.equal((await w.db[role].query(`SELECT 1 FROM ${t}`)).rowCount, 0, `${role} ${t}`);
  await assert.rejects(w.db.timer.query('SELECT state FROM offers'), /permission denied/);
  const chain = (await w.root.query<{ id: string }>('SELECT id FROM tenants')).rows; for (const t of chain) assert.deepEqual((await withScope(w.db.audit, { tenantId: t.id, regionId: '', countryCode: '', orgPath: '', userId: '' }, (c) => c.query('SELECT * FROM audit_check()'))).rows, []);
});
test('a login of the services that can pass row security stops the set-up', async () => {
  await w.root.query('ALTER ROLE frd_ai BYPASSRLS'); try { await assert.rejects(checkLogins(w.db.owner), /frd_ai/); } finally { await w.root.query('ALTER ROLE frd_ai NOBYPASSRLS'); }
  const stranger = `${new URL(w.db.url).username}_x`; await w.root.query(`CREATE ROLE ${stranger} LOGIN`); const u = new URL(w.db.url); u.username = stranger; const p = new pg.Pool({ connectionString: u.toString(), max: 1 });
  try { await assert.rejects(checkLogins(p), /cannot see its own rows/); } finally { await p.end(); await w.root.query(`DROP ROLE ${stranger}`); }
});
test('the timer hears when each save in the running app is due', async () => {
  const x = w, heard: number[] = [], hear = x.app.timer.hear.bind(x.app.timer); x.app.timer.hear = (at) => { heard.push(at); hear(at); };
  const c = await join(x, 'destination'), o = await found(x, c.token, 'OFFERED'), due = (await x.root.query<{ due_at: Date }>('SELECT due_at FROM offers WHERE id = $1', [o.id])).rows[0]!.due_at.getTime(); assert.ok(heard.includes(due));
  x.app.timer.hear = hear;
});
for (const [country, noon] of [['EG', '10:00'], ['DE', '11:00'], ['US', '18:00']] as const) test(`${country}: the partners finish a run by themselves when the visitor walks away`, async () => {
  const x = await world(country, Date.parse(`2026-12-23T${noon}:00Z`));
  try {
    const v = await join(x, 'volunteer'); await open(x, v.token); for (let i = 0; i < 25; i++) await later(x);
    const s = (await x.root.query<{ status: string }>('SELECT status FROM offers')).rows; assert.deepEqual(s.map((r) => r.status), ['RECEIVED']);
    await later(x); x.clock += 6 * 3_600_000; assert.equal(await x.app.sweep(), 0, 'and then it is quiet');
  } finally { await x.close(); }
});
