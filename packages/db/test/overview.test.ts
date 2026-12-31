import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { withScope, type DbScope } from '../src/index.ts';
import { addResult, approve, carry, freshDb, LINE, newOffer, seed, setFacts, type Db, type Seeded } from './helpers.ts';

/** One organisation in two countries, with two areas in the first, and another organisation beside it. */
let db: Db, eg: Seeded, eg2: Seeded, gb: Seeded, other: Seeded, boss: DbScope, stranger: DbScope; const L = [LINE];
const run = (s: DbScope, sql: string, v: unknown[] = []) => withScope(db.app, s, (c) => c.query(sql, v));
const person = async (s: DbScope, role: string, path = s.orgPath): Promise<DbScope> => { const id = randomUUID(); await db.owner.query("INSERT INTO people (id, tenant_id, region_id, country_code, org_path, role, login, display_name, password_hash) VALUES ($1,$2,$3,$4,$5,$6,$7,'Invented','h')", [id, s.tenantId, s.regionId, s.countryCode, path, role, id]); return { ...s, orgPath: path, userId: id }; };
const node = (s: DbScope, code: string) => db.owner.query('INSERT INTO org_nodes (tenant_id, region_id, country_code, path, name, code) VALUES ($1,$2,$3,$4,$5,$5)', [s.tenantId, s.regionId, s.countryCode, s.orgPath, code]);
interface Row { country: string; area: string; source: string | null; destination: string | null; offers: number; delivered: number; refused: number; served: number | null; waiting: number }
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const counts = async (s: DbScope, from = day(-3), to = day(1)): Promise<Row[]> => (await run(s, 'SELECT * FROM overview_counts($1, $2, now())', [from, to])).rows as Row[];
const give = async (s: DbScope, who: string, yes = true) => (await run(s, 'SELECT set_overview($1, $2) AS ok', [who, yes])).rows[0].ok as boolean;
const holds = async (id: string) => (await db.owner.query('SELECT 1 FROM overseers WHERE person_id = $1', [id])).rowCount === 1;
const total = (rows: Row[], k: 'offers' | 'delivered' | 'refused' | 'served' | 'waiting') => rows.reduce((n, r) => n + (r[k] ?? 0), 0);
async function delivered(x: Seeded, people: number[]): Promise<string> {
  const s = x.scope, id = await newOffer(db, s); await addResult(db, s, id, 1, 'ALLOW', L); await setFacts(db, s, id, 'IN_REVIEW', 1, L); await approve(db, s, id, 1, x.dispatcher);
  const more = { approval: { factsVersion: 1 } }; for (const to of ['OFFERED', 'ACCEPTED', 'CLAIMED']) await setFacts(db, s, id, to, 1, L, more); await carry(db, s, id, 1, L, more);
  for (const n of people) await run({ ...s, userId: x.charityPerson }, 'INSERT INTO served (offer_id, tenant_id, region_id, country_code, people, by) VALUES ($1,$2,$3,$4,$5,$6)', [id, s.tenantId, s.regionId, s.countryCode, n, x.charityPerson]);
  return id;
}
before(async () => {
  db = await freshDb(); eg = await seed(db); const t = eg.scope.tenantId; eg2 = await seed(db, { tenantId: t, regionId: eg.scope.regionId, path: 'eg.city.b' }); gb = await seed(db, { tenantId: t, country: 'GB' }); other = await seed(db, { country: 'US' });
  for (const [x, code] of [[eg, 'area-a'], [eg2, 'area-b'], [gb, 'area-gb'], [other, 'area-us']] as const) await node(x.scope, code);
  boss = await person(eg.scope, 'volunteer'); stranger = await person(other.scope, 'admin', 'us.city'); await db.owner.query('INSERT INTO overseers (person_id) VALUES ($1), ($2)', [boss.userId, stranger.userId]);
  await delivered(eg, [30, 40]); await delivered(gb, [7]); await delivered(gb, []); await delivered(other, [900]);
  await newOffer(db, eg.scope); await setFacts(db, eg2.scope, await newOffer(db, eg2.scope), 'BLOCKED', 1, L);
});
after(() => db.close());

test('two countries add up to the sum of their areas, and another organisation is never in it', async () => {
  const rows = await counts(boss); assert.deepEqual(rows.map((r) => [r.country, r.area, r.offers, r.delivered, r.refused, r.served, r.waiting]), [['EG', 'area-a', 2, 1, 0, 40, 0], ['EG', 'area-b', 1, 0, 1, null, 0], ['GB', 'area-gb', 2, 2, 0, 7, 0]]);
  assert.equal(total(rows, 'offers'), (await db.owner.query('SELECT 1 FROM offers WHERE tenant_id = $1', [eg.scope.tenantId])).rowCount); assert.deepEqual((await counts(stranger)).map((r) => [r.country, r.served]), [['US', 900]]);
});
test('the answer has the fixed columns only, and no id of an offer or a person', async () => {
  const rows = await counts(boss); for (const r of rows) assert.deepEqual(Object.keys(r), ['country', 'area', 'source', 'destination', 'offers', 'delivered', 'refused', 'served', 'waiting']);
  assert.doesNotMatch(JSON.stringify(rows), /[0-9a-f]{8}-[0-9a-f]{4}|Invented person/);
});
test('without the right there is no row, whatever the role, the area or the scope that is claimed', async () => {
  const admin = await person(eg.scope, 'admin', 'eg.city'), joining = await person(eg.scope, 'applicant'); await db.owner.query('INSERT INTO overseers (person_id) VALUES ($1)', [joining.userId]);
  for (const s of [admin, joining, eg.scope, { ...eg.scope, userId: eg.donorPerson }, gb.scope, other.scope, { ...eg.scope, userId: randomUUID() }, { ...eg.scope, userId: '00000000-0000-0000-0000-000000000000' }, { ...boss, tenantId: other.scope.tenantId, regionId: other.scope.regionId, countryCode: 'US' }]) assert.deepEqual(await counts(s), []);
  await assert.rejects(run(boss, 'SELECT 1 FROM overseers'), /permission denied/); await assert.rejects(run(admin, 'INSERT INTO overseers (person_id) VALUES ($1)', [admin.userId]), /permission denied/);
  for (const pool of [db.rules, db.ai, db.timer]) await assert.rejects(withScope(pool, boss, (c) => c.query('SELECT * FROM overview_counts($1, $1, now())', [day(0)])), /permission denied/);
  assert.equal((await run(boss, 'SELECT 1 FROM offers WHERE country_code = $1', ['GB'])).rowCount, 0, 'row security shows an overseer no more offers than before');
  const shut = await person(eg.scope, 'dispatcher'); await db.owner.query('INSERT INTO overseers (person_id) VALUES ($1)', [shut.userId]); assert.equal((await counts(shut)).length, 3); await db.owner.query('UPDATE people SET closed_at = now() WHERE id = $1', [shut.userId]); assert.deepEqual(await counts(shut), [], 'a closed account');
});
test('only somebody who has the right gives it, inside their organisation, and the trail says so', async () => {
  const admin = await person(eg.scope, 'admin', 'eg.city');
  for (const s of [admin, eg.scope, gb.scope]) await assert.rejects(give(s, admin.userId), /only somebody with the overview/);
  assert.equal(await give(boss, other.dispatcher), false); assert.equal(await give(stranger, admin.userId), false); assert.equal(await holds(other.dispatcher), false); assert.equal(await give(boss, (await person(eg.scope, 'applicant')).userId), false);
  assert.equal(await give(boss, gb.dispatcher), true); assert.equal((await counts(gb.scope)).length, 3); assert.equal(await give(boss, gb.dispatcher, false), true); assert.deepEqual(await counts(gb.scope), []);
  const log = (await db.owner.query("SELECT action, actor_id, country_code, delta FROM audit_log WHERE action LIKE 'overview%' ORDER BY seq")).rows; assert.deepEqual(log.map((x) => [x.action, x.actor_id, x.country_code, x.delta]), ['overview_given', 'overview_taken'].map((a) => [a, boss.userId, 'GB', { person: gb.dispatcher, branch: 'gb.city.a' }]));
});
test('an admin who sets the password of an overseer ends the right, so nobody takes it over that way', async () => {
  const admin = await person(eg.scope, 'admin', 'eg.city'), target = await person(eg.scope, 'dispatcher'), set = (s: DbScope, h: string) => run(s, 'UPDATE people SET password_hash = $2 WHERE id = $1', [target.userId, h]);
  await give(boss, target.userId); await set(target, 'own'); assert.equal(await holds(target.userId), true, 'their own new password'); await run(admin, "UPDATE people SET display_name = 'Other name' WHERE id = $1", [target.userId]); assert.equal(await holds(target.userId), true);
  assert.equal((await set(admin, 'known to the admin')).rowCount, 1); assert.equal(await holds(target.userId), false); assert.deepEqual(await counts(target), []);
  const last = (await db.owner.query("SELECT action, actor_id FROM audit_log WHERE action LIKE 'overview%' ORDER BY seq DESC LIMIT 1")).rows[0]; assert.deepEqual([last.action, last.actor_id], ['overview_taken', admin.userId]);
  await give(boss, admin.userId); await give(boss, target.userId); await set(admin, 'again'); assert.equal(await holds(target.userId), true, 'an admin with the right wins nothing');
});
test('waiting too long is what the timer is due to move, or has flagged', async () => {
  const s = eg.scope, id = await newOffer(db, s), waiting = async () => total(await counts(boss), 'waiting');
  await run(s, "UPDATE offers SET due_at = now() + interval '1 hour' WHERE id = $1", [id]); assert.equal(await waiting(), 0); await run(s, "UPDATE offers SET due_at = now() - interval '1 minute' WHERE id = $1", [id]); assert.equal(await waiting(), 1);
  await run(s, "UPDATE offers SET due_at = NULL, state = state || '{\"receiptOverdue\": true}' WHERE id = $1", [id]); assert.equal(await waiting(), 1); await setFacts(db, s, id, 'CANCELLED', 1, L, { receiptOverdue: true }); assert.equal(await waiting(), 0, 'closed');
});
test('a practice area is in no count, and nobody signed in can make one', async () => {
  const before = await counts(boss), admin = await person(eg.scope, 'admin', 'eg.city'); await assert.rejects(run(admin, "UPDATE org_nodes SET practice = true WHERE path = 'eg.city.b'"), /permission denied/);
  await assert.rejects(run(admin, "INSERT INTO org_nodes (tenant_id, region_id, country_code, path, name, practice) VALUES ($1,$2,'EG','eg.city.c','c',true)", [admin.tenantId, admin.regionId]), /permission denied/);
  // Since 023 not even the owner turns a real area into practice, so the trigger is off for this one look at the counts.
  const turn = async (on: boolean) => { const c = await db.owner.connect(); try { await c.query("SET session_replication_role = 'replica'"); await c.query("UPDATE org_nodes SET practice = $2 WHERE path = 'eg.city.b' AND tenant_id = $1", [eg.scope.tenantId, on]); } finally { await c.query("SET session_replication_role = 'origin'"); c.release(); } };
  await assert.rejects(db.owner.query("UPDATE org_nodes SET practice = true WHERE path = 'eg.city.b' AND tenant_id = $1", [eg.scope.tenantId]), /stays practice or real/);
  await turn(true); const now = await counts(boss); await turn(false);
  assert.deepEqual(now, before.filter((r) => r.area !== 'area-b')); assert.equal(before.length - now.length, 1);
});
test('days are the days of each city, and an offer with no destination is counted once', async () => {
  const at = async (x: Seeded, iso: string) => { const id = randomUUID(), s = x.scope; await run(s, `INSERT INTO offers (id, tenant_id, region_id, country_code, org_path, client_key, status, state, created_at) VALUES ($1::uuid,$2,$3,$4,$5,$1::uuid::text,'CAPTURED',jsonb_build_object('lines', '[]'::jsonb, 'donorId', $6::text, 'receiverId', NULL),$7)`, [id, s.tenantId, s.regionId, s.countryCode, s.orgPath, x.donorParty, iso]); };
  await db.owner.query("UPDATE regions SET time_zone = 'America/Chicago' WHERE id = $1", [gb.scope.regionId]);
  await at(eg, '2026-03-09T23:30:00Z'); await at(gb, '2026-03-09T23:30:00Z'); // the tenth in Cairo, still the ninth in Chicago
  assert.deepEqual((await counts(boss, '2026-03-09', '2026-03-09')).map((r) => [r.country, r.destination, r.offers]), [['GB', null, 1]]); assert.deepEqual((await counts(boss, '2026-03-10', '2026-03-10')).map((r) => [r.country, r.destination, r.offers]), [['EG', null, 1]]);
});
