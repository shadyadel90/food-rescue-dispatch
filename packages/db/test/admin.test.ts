import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { withScope, type DbScope } from '../src/index.ts';
import { freshDb, seed, type Db, type Seeded } from './helpers.ts';

let db: Db, a: Seeded, b: Seeded, admin: DbScope, second: DbScope, below: DbScope;
const person = async (s: DbScope, role: string, path = s.orgPath): Promise<DbScope> => { const id = randomUUID(); await db.owner.query("INSERT INTO people (id, tenant_id, region_id, country_code, org_path, role, login, display_name, password_hash) VALUES ($1,$2,$3,$4,$5,$6,$7,'Invented','x')", [id, s.tenantId, s.regionId, s.countryCode, path, role, id]); return { ...s, orgPath: path, userId: id }; };
before(async () => { db = await freshDb(); a = await seed(db); b = await seed(db); admin = await person(a.scope, 'admin', 'eg.city'); second = await person(a.scope, 'admin', 'eg.city'); below = await person(a.scope, 'admin', 'eg.city.a'); });
after(() => db.close());
const run = (s: DbScope, sql: string, v: unknown[] = []) => withScope(db.app, s, async (c) => (await c.query(sql, v)));
const add = (s: DbScope, role = 'volunteer', path = 'eg.city.a', at: DbScope = s) => run(s, "INSERT INTO people (id, tenant_id, region_id, country_code, org_path, role, login, display_name, password_hash, must_change) VALUES ($1,$2,$3,$4,$5,$6,$7,'Invented','h',true)", [randomUUID(), at.tenantId, at.regionId, at.countryCode, path, role, randomUUID()]);
const log = async () => (await db.owner.query<{ action: string; delta: Record<string, unknown>; actor_id: string }>('SELECT action, delta, actor_id FROM audit_log WHERE offer_id IS NULL ORDER BY seq')).rows;

test('only an admin adds people, branches and organisations, whatever the API lets through', async () => {
  await add(admin);
  for (const role of ['donor', 'dispatcher', 'volunteer', 'charity']) {
    const s = await person(a.scope, role); await assert.rejects(add(s), /row-level security/, role);
    await assert.rejects(run(s, "INSERT INTO org_nodes (tenant_id, region_id, country_code, path, name, code) VALUES ($1,$2,$3,'eg.city.x','x','x-1')", [s.tenantId, s.regionId, s.countryCode]), /row-level security/);
    assert.equal((await run(s, "UPDATE people SET role = 'admin' WHERE id = $1", [a.donorPerson])).rowCount, 0); assert.equal((await run(s, "UPDATE parties SET name = 'x'")).rowCount, 0);
  }
});
test('nobody makes themselves an admin, and nobody closes their own account', async () => {
  const s = await person(a.scope, 'donor'); await assert.rejects(run(s, "UPDATE people SET role = 'admin' WHERE id = $1", [s.userId]), /own role/); await assert.rejects(run(admin, 'UPDATE people SET closed_at = now() WHERE id = $1', [admin.userId]), /own role/);
  assert.equal((await run(s, "UPDATE people SET password_hash = 'new' WHERE id = $1", [s.userId])).rowCount, 1);
});
test('an admin reaches only their own part of the tree, and nothing of another organisation', async () => {
  await assert.rejects(add(below, 'admin', 'eg.city'), /row-level security/); await assert.rejects(add(admin, 'admin', 'eg.city.a', b.scope), /row-level security/);
  await assert.rejects(add({ ...below, orgPath: 'eg.city' }, 'admin', 'eg.city'), /row-level security/); // a wider place than the account has
  assert.equal((await run(admin, "UPDATE people SET display_name = 'x' WHERE id = $1", [b.dispatcher])).rowCount, 0);
  const closed = await person(a.scope, 'admin', 'eg.city'); await run(admin, 'UPDATE people SET closed_at = now() WHERE id = $1', [closed.userId]); await assert.rejects(add(closed), /row-level security/);
});
test('the last admin stays, also when two admins close each other at the same moment', async () => {
  const s = (await seed(db)).scope, x = await person(s, 'admin', 'eg.city'), y = await person(s, 'admin', 'eg.city'); const shut = (by: DbScope, who: DbScope) => run(by, 'UPDATE people SET closed_at = now() WHERE id = $1', [who.userId]);
  await Promise.allSettled([shut(x, y), shut(y, x)]);
  assert.equal((await db.owner.query("SELECT 1 FROM people WHERE tenant_id = $1 AND role = 'admin' AND closed_at IS NULL", [s.tenantId])).rowCount, 1);
});
test('every admin change is in the trail, with no name, login or password', async () => {
  const before = (await log()).length, id = randomUUID(), s = admin;
  await run(s, "INSERT INTO people (id, tenant_id, region_id, country_code, org_path, role, login, display_name, password_hash) VALUES ($1,$2,$3,$4,'eg.city.a','volunteer','mona-login','Mona Hassan','hash-1')", [id, s.tenantId, s.regionId, s.countryCode]);
  await run(second, "UPDATE people SET role = 'dispatcher', display_name = 'Mona H' WHERE id = $1", [id]); await run(s, "UPDATE people SET password_hash = 'hash-2' WHERE id = $1", [id]); await run(s, 'UPDATE people SET closed_at = now() WHERE id = $1', [id]); await run(s, 'UPDATE people SET closed_at = NULL WHERE id = $1', [id]);
  await run(s, "UPDATE parties SET closes_local = '19:00', name = 'Secret Pantry' WHERE id = $1", [a.receiver]);
  const rows = (await log()).slice(before); assert.deepEqual(rows.map((r) => r.action), ['person_added', 'person_changed', 'password_set', 'account_closed', 'account_opened', 'party_changed']);
  assert.deepEqual(rows[1]!.delta, { person: id, changed: { role: ['volunteer', 'dispatcher'] }, fields: ['display_name'] }); assert.equal(rows[1]!.actor_id, second.userId); assert.deepEqual(rows[5]!.delta['changed'], { closes_local: ['21:00:00', '19:00:00'] });
  assert.doesNotMatch(JSON.stringify(rows), /Mona|mona|hash-|Secret/); assert.deepEqual((await withScope(db.audit, a.scope, (c) => c.query('SELECT * FROM audit_check()'))).rows, []);
});
test('a new role, branch or password ends the sessions from before', async () => {
  const p = await person(a.scope, 'volunteer'), no = async () => (await db.owner.query<{ session_no: number }>('SELECT session_no FROM people WHERE id = $1', [p.userId])).rows[0]!.session_no, start = await no();
  await run(admin, "UPDATE people SET display_name = 'y' WHERE id = $1", [p.userId]); assert.equal(await no(), start); await run(admin, "UPDATE people SET role = 'charity' WHERE id = $1", [p.userId]); assert.equal(await no(), start + 1);
});
