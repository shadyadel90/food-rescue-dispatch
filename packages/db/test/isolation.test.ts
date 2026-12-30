import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { withScope, type DbScope } from '../src/index.ts';
import { freshDb, newOffer, seed, type Db, type Seeded } from './helpers.ts';

let db: Db, a: Seeded, b: Seeded, region2: Seeded, branch2: Seeded, offerA: string;
const TABLES = ['org_nodes', 'people', 'parties', 'offers', 'rule_results', 'approvals', 'offer_events', 'extractions', 'arrival_results', 'audit_log', 'llm_costs', 'media_objects', 'notifications', 'served', 'applications', 'training_passes', 'tenants', 'regions'];
before(async () => {
  db = await freshDb();
  a = await seed(db); b = await seed(db, { country: 'GB' });
  region2 = await seed(db, { tenantId: a.scope.tenantId });
  branch2 = await seed(db, { tenantId: a.scope.tenantId, regionId: a.scope.regionId, path: 'eg.city.b' });
  offerA = await newOffer(db, a.scope);
});
after(() => db.close());
const sees = async (s: DbScope, id = offerA) => (await withScope(db.app, s, (c) => c.query('SELECT 1 FROM offers WHERE id=$1', [id]))).rowCount;

test('the owner scope sees its own offer', async () => assert.equal(await sees(a.scope), 1));
test('another tenant sees nothing', async () => assert.equal(await sees(b.scope), 0));
test('the same tenant in another region sees nothing', async () => assert.equal(await sees(region2.scope), 0));
test('the right tenant and region with the wrong country sees nothing', async () => assert.equal(await sees({ ...a.scope, countryCode: 'GB' }), 0));
test('a sibling branch sees nothing, a parent sees it', async () => { assert.equal(await sees(branch2.scope), 0); assert.equal(await sees({ ...a.scope, orgPath: 'eg.city' }), 1); });
test('with no scope set, every table is empty for every role', async () => {
  for (const t of TABLES) assert.equal((await db.app.query(`SELECT count(*)::int AS n FROM ${t}`)).rows[0].n, 0, t);
  assert.equal((await db.ai.query('SELECT count(*)::int AS n FROM llm_costs')).rows[0].n, 0);
});
test('a scope does not stay behind on a pooled connection', async () => {
  for (let i = 0; i < 6; i++) { await sees(a.scope); assert.equal((await db.app.query('SELECT count(*)::int AS n FROM offers')).rows[0].n, 0); }
});
test('cross-scope writes are refused: insert, move and update', async () => {
  await assert.rejects(withScope(db.app, b.scope, (c) => c.query("INSERT INTO offers (id, tenant_id, region_id, country_code, org_path, client_key, status, state) VALUES ($1,$2,$3,$4,$5,'x','CAPTURED','{\"lines\":[]}')", [randomUUID(), a.scope.tenantId, a.scope.regionId, 'EG', a.scope.orgPath])), /row-level security/);
  assert.equal((await withScope(db.app, b.scope, (c) => c.query("UPDATE offers SET state='{\"lines\":[]}' WHERE id=$1", [offerA]))).rowCount, 0);
  await assert.rejects(withScope(db.app, a.scope, (c) => c.query('UPDATE offers SET tenant_id=$2 WHERE id=$1', [offerA, b.scope.tenantId])));
});
test('a region cannot be paired with a country it is not in', async () => {
  const s = { ...a.scope, countryCode: 'GB', orgPath: 'gb', userId: '00000000-0000-0000-0000-000000000000' }; // a person would be stopped before the foreign key is asked
  await assert.rejects(newOffer(db, s), /foreign key/);
});
test('every table with a tenant has forced row security and a policy', async () => {
  const r = await db.owner.query("SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity, (SELECT count(*)::int FROM pg_policy p WHERE p.polrelid=c.oid) AS policies FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r' AND EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attname='tenant_id' AND NOT a.attisdropped)");
  assert.ok(r.rows.length >= 12);
  for (const t of r.rows) assert.ok(t.relrowsecurity && t.relforcerowsecurity && t.policies > 0, t.relname);
});
test('no service role can bypass row security or owns a table', async () => {
  const r = await db.owner.query("SELECT rolname FROM pg_roles WHERE rolname LIKE 'frd\\_%' AND rolname <> 'frd_owner' AND (rolsuper OR rolbypassrls)"); assert.equal(r.rowCount, 0);
  const o = await db.owner.query("SELECT tablename FROM pg_tables WHERE schemaname='public' AND tableowner IN ('frd_app','frd_rules','frd_ai')"); assert.equal(o.rowCount, 0);
});
test('people are anonymised, not deleted', async () => {
  await withScope(db.app, a.scope, (c) => c.query('SELECT anonymize_person($1)', [a.donorPerson])); // someone else, and not an admin: nothing happens
  assert.notEqual((await db.owner.query('SELECT login FROM people WHERE id=$1', [a.donorPerson])).rows[0].login, null);
  await withScope(db.app, { ...a.scope, userId: a.donorPerson }, (c) => c.query('SELECT anonymize_person($1)', [a.donorPerson]));
  const r = await withScope(db.app, a.scope, (c) => c.query('SELECT login, display_name, phone_e164, password_hash FROM people WHERE id=$1', [a.donorPerson]));
  assert.deepEqual(r.rows[0], { login: null, display_name: 'Removed person', phone_e164: null, password_hash: null });
  await assert.rejects(withScope(db.app, a.scope, (c) => c.query('DELETE FROM people WHERE id=$1', [a.donorPerson])), /permission denied/);
});
test('the same offer key stored twice is one offer', async () => { await newOffer(db, a.scope, 'same'); await assert.rejects(newOffer(db, a.scope, 'same'), /duplicate key/); });
