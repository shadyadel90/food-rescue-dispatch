import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { withScope, type DbScope } from '../src/index.ts';
import { freshDb, newOffer, seed, type Db, type Seeded } from './helpers.ts';

let db: Db, a: Seeded, gb: Seeded, area2: Seeded, admin: DbScope, far: DbScope, beside: DbScope;
const run = (s: DbScope, sql: string, v: unknown[] = []) => withScope(db.app, s, (c) => c.query(sql, v));
const boss = async (s: DbScope, path = s.orgPath): Promise<DbScope> => { const id = randomUUID(); await db.owner.query("INSERT INTO people (id, tenant_id, region_id, country_code, org_path, role, login, display_name) VALUES ($1,$2,$3,$4,$5,'admin',$6,'Invented')", [id, s.tenantId, s.regionId, s.countryCode, path, id]); return { ...s, orgPath: path, userId: id }; };
const node = (s: DbScope, code: string, open: boolean) => db.owner.query('INSERT INTO org_nodes (tenant_id, region_id, country_code, path, name, code, open_to_join) VALUES ($1,$2,$3,$4,$5,$5,$6)', [s.tenantId, s.regionId, s.countryCode, s.orgPath, code, open]);
const PLACE = { type: 'bakery', name: 'Invented oven', where: 'Behind the mill' };
const apply = async (wants = 'volunteer', area = 'area-a', place: object | null = wants === 'volunteer' ? null : PLACE, login: string = randomUUID()): Promise<string | null> => { const id = randomUUID(), r = await db.app.query('SELECT apply_to_join($1,$2,$3,$4,$5,$6,$7,now()) AS ok', [id, area, wants, login, 'Invented applicant', 'hash', place]); return r.rows[0].ok ? id : null; };
const decide = async (s: DbScope, id: string, yes = true, place: string | null = null, reason: string | null = yes ? null : 'other') => (await run(s, "SELECT decide_application($1,$2,$3,$4,'1.0',now()) AS ok", [id, yes, reason, place])).rows[0].ok as boolean;
const as = (userId: string, s = a.scope): DbScope => ({ ...s, userId });
const pass = (id: string, version = '1.0', by = as(id)) => run(by, 'INSERT INTO training_passes VALUES ($1,$2,$3,$4,$5,now())', [id, by.tenantId, by.regionId, by.countryCode, version]);
const row = async (id: string) => (await db.owner.query('SELECT p.role, p.place_id, p.session_no, a.state, a.decided_by, a.reason FROM people p JOIN applications a ON a.person_id = p.id WHERE p.id = $1', [id])).rows[0];
before(async () => {
  db = await freshDb(); a = await seed(db); gb = await seed(db, { country: 'GB' }); area2 = await seed(db, { tenantId: a.scope.tenantId, regionId: a.scope.regionId, path: 'eg.city.b' });
  await node(a.scope, 'area-a', true); await node(area2.scope, 'area-b', false); await node(gb.scope, 'area-gb', true);
  admin = await boss(a.scope, 'eg.city'); beside = await boss(area2.scope); far = await boss(gb.scope); await newOffer(db, a.scope);
});
after(() => db.close());

test('an applicant finds nothing in any table but their own row, application and passes', async () => {
  const id = (await apply())!, other = (await apply())!, me = as(id); await pass(id); await pass(other);
  const tables = (await db.owner.query<{ t: string }>("SELECT table_name AS t FROM information_schema.role_table_grants WHERE grantee = 'frd_app' AND privilege_type = 'SELECT' AND table_name <> 'schema_migrations'")).rows.map((r) => r.t);
  assert.ok(tables.length >= 17, 'every table that the API may read');
  for (const t of tables) { const n = (await run(me, `SELECT count(*)::int AS n FROM ${t}`)).rows[0].n; assert.equal(n, ['people', 'applications', 'training_passes'].includes(t) ? 1 : 0, t); }
  assert.equal((await run(me, 'SELECT id FROM people')).rows[0].id, id); assert.ok((await run(a.scope, 'SELECT 1 FROM offers')).rowCount! > 0, 'a dispatcher still sees them');
  await assert.rejects(run(me, "INSERT INTO offers (id, tenant_id, region_id, country_code, org_path, client_key, status, state) VALUES ($1,$2,$3,'EG',$4,'k','CAPTURED','{\"lines\":[]}')", [randomUUID(), a.scope.tenantId, a.scope.regionId, a.scope.orgPath]), /row-level security/);
});
test('nobody gives themselves a role, and an admin cannot go round the approval', async () => {
  const id = (await apply())!; await assert.rejects(run(as(id), "UPDATE people SET role = 'volunteer' WHERE id = $1", [id]), /own role|row-level security/);
  await assert.rejects(run(as(id), "UPDATE applications SET state = 'approved'"), /permission denied/); await assert.rejects(run(admin, "UPDATE applications SET state = 'approved'"), /permission denied/); await assert.rejects(run(admin, 'INSERT INTO applications SELECT * FROM applications'), /permission denied/);
  assert.equal((await run(admin, "UPDATE people SET role = 'volunteer' WHERE id = $1", [id])).rowCount, 0); assert.equal((await run(admin, "UPDATE people SET password_hash = 'mine' WHERE id = $1", [id])).rowCount, 0);
  await assert.rejects(run(admin, "UPDATE people SET role = 'applicant' WHERE id = $1", [a.volunteer]), /row-level security/);
  await assert.rejects(run(admin, "INSERT INTO people (id, tenant_id, region_id, country_code, org_path, role, login, display_name) VALUES ($1,$2,$3,'EG','eg.city.a','applicant','x-1','x')", [randomUUID(), a.scope.tenantId, a.scope.regionId]), /row-level security/);
  assert.equal((await run(as(id), "UPDATE people SET password_hash = 'new' WHERE id = $1", [id])).rowCount, 1, 'their own password is theirs'); assert.equal((await row(id)).role, 'applicant');
});
test('without a pass of today’s cards nobody becomes a volunteer, and nobody passes for somebody else', async () => {
  const id = (await apply())!; await assert.rejects(decide(admin, id), /not passed the training/); await pass(id, '0.9'); await assert.rejects(decide(admin, id), /not passed the training/, 'older cards');
  for (const by of [admin, a.scope, far]) await assert.rejects(pass(id, '1.0', by), /row-level security/);
  await pass(id); assert.equal(await decide(admin, id), true); assert.deepEqual(await row(id), { role: 'volunteer', place_id: null, session_no: 2, state: 'approved', decided_by: admin.userId, reason: null });
  await assert.rejects(db.owner.query('DELETE FROM training_passes'), /append only/); assert.equal((await run(as(a.volunteer), 'SELECT 1 FROM training_passes')).rowCount, 0, 'who passed is for them and the admin'); assert.ok((await run(admin, 'SELECT 1 FROM training_passes')).rowCount! > 0);
});
test('only an admin of the area sees an application and decides it', async () => {
  const id = (await apply())!; await pass(id);
  for (const p of [a.dispatcher, a.volunteer, a.donorPerson, a.charityPerson, id, randomUUID()]) { await assert.rejects(decide(as(p), id), /only an admin/); if (p !== id) assert.equal((await run(as(p), 'SELECT 1 FROM applications')).rowCount, 0); }
  for (const s of [beside, far]) { assert.equal(await decide(s, id), false); assert.equal((await run(s, 'SELECT 1 FROM applications WHERE person_id = $1', [id])).rowCount, 0); }
  await assert.rejects(decide({ ...beside, orgPath: 'eg.city' }, id), /only an admin/, 'a wider place than the account has'); await assert.rejects(decide({ ...a.scope, userId: far.userId }, id), /only an admin/);
  assert.deepEqual([(await row(id)).role, (await row(id)).state], ['applicant', 'waiting']);
});
test('a place person gets an open place of the same area and side, and is decided once', async () => {
  const id = (await apply('source'))!, to = (await apply('destination', 'area-a', { ...PLACE, type: 'charity' }))!;
  for (const wrong of [null, a.receiver, area2.donorParty, gb.donorParty, randomUUID()]) await assert.rejects(decide(admin, id, true, wrong), /not a place of this branch/);
  await db.owner.query('UPDATE parties SET closed_at = now() WHERE id = $1', [a.donorParty]); await assert.rejects(decide(admin, id, true, a.donorParty), /not a place/); await db.owner.query('UPDATE parties SET closed_at = NULL WHERE id = $1', [a.donorParty]);
  const both = await Promise.allSettled([decide(admin, id, true, a.donorParty), decide(admin, id, false)]); assert.equal(both.filter((r) => r.status === 'fulfilled').length, 1, 'two admins at the same moment');
  assert.equal(await decide(admin, to, true, a.receiver), true); assert.deepEqual([(await row(to)).role, (await row(to)).place_id], ['charity', a.receiver]); await assert.rejects(decide(admin, to, false), /already decided/);
});
test('the form makes applicants only, in open areas only', async () => {
  assert.deepEqual((await db.app.query('SELECT * FROM join_areas()')).rows, [{ code: 'area-a', country: 'EG', practice: false }, { code: 'area-gb', country: 'GB', practice: false }]);
  for (const area of ['area-b', 'nowhere', '']) assert.equal(await apply('volunteer', area), null, area); await assert.rejects(apply('admin'), /check constraint/);
  await assert.rejects(apply('source', 'area-a', null), /check constraint/); await assert.rejects(apply('volunteer', 'area-a', PLACE), /check constraint/); await assert.rejects(apply('source', 'area-a', { ...PLACE, role: 'admin' }), /a type, a name/);
  await apply('volunteer', 'area-a', null, 'Same-One'); await assert.rejects(apply('volunteer', 'area-a', null, 'same-one'), /people_tenant_id_login_key/);
  assert.equal((await db.owner.query("SELECT 1 FROM people WHERE display_name = 'Invented applicant' AND role NOT IN ('applicant', 'volunteer', 'donor', 'charity')")).rowCount, 0); assert.equal((await db.owner.query("SELECT 1 FROM people WHERE role = 'applicant' AND id NOT IN (SELECT person_id FROM applications)")).rowCount, 0);
});
test('only an admin opens an area, only their own, and the trail keeps who did what with no name', async () => {
  const set = (s: DbScope, path: string, open = true) => run(s, 'UPDATE org_nodes SET open_to_join = $2 WHERE path = $1', [path, open]);
  for (const s of [a.scope, as(a.volunteer), far, { ...beside, orgPath: 'eg.city' }]) assert.equal((await set(s, 'eg.city.a', false)).rowCount, 0); assert.equal((await set(beside, 'eg.city.a', false)).rowCount, 0);
  assert.equal((await set(admin, 'eg.city.b')).rowCount, 1); assert.equal((await set(admin, 'eg.city.b')).rowCount, 1); await set(admin, 'eg.city.b', false);
  const id = (await apply())!; await decide(admin, id, false, null, 'not_needed'); assert.deepEqual([(await row(id)).role, (await row(id)).reason], ['applicant', 'not_needed']);
  const log = (await db.owner.query("SELECT action, actor_id, delta FROM audit_log WHERE action LIKE 'joining%' OR action = 'application_refused' ORDER BY seq DESC LIMIT 3")).rows;
  assert.deepEqual(log.map((x) => x.action), ['application_refused', 'joining_closed', 'joining_opened']); assert.deepEqual(log[0].delta, { person: id, branch: 'eg.city.a' }); assert.ok(log.every((x) => x.actor_id === admin.userId)); assert.doesNotMatch(JSON.stringify(log), /Invented/);
  assert.deepEqual((await withScope(db.audit, a.scope, (c) => c.query('SELECT * FROM audit_check()'))).rows, []);
});
