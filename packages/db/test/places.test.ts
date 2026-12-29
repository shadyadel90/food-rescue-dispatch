import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { withScope, type DbScope } from '../src/index.ts';
import { addResult, approve, carry, freshDb, LINE, newOffer, seed, setFacts, type Db, type Seeded } from './helpers.ts';

let db: Db, a: Seeded, b: Seeded, gb: Seeded, area2: Seeded, source2: string, dest2: string; const who: Record<'donor' | 'donor2' | 'charity' | 'charity2', DbScope> = {} as never;
const run = (s: DbScope, sql: string, v: unknown[] = []) => withScope(db.app, s, (c) => c.query(sql, v));
const scopeOf = (s: DbScope, userId: string): DbScope => ({ ...s, userId });
const party = async (s: DbScope, kind: string, name = 'Second place') => { const id = randomUUID(); await db.owner.query("INSERT INTO parties (id, tenant_id, region_id, country_code, org_path, kind, name, lat, lng, cell, nonprofit, closes_local) VALUES ($1,$2,$3,$4,$5,$6,$7,31.2,29.9,'d1',true,'21:00')", [id, s.tenantId, s.regionId, s.countryCode, s.orgPath, kind, name]); return id; };
const person = async (s: DbScope, role: string, place: string | null = null) => { const id = randomUUID(); await db.owner.query("INSERT INTO people (id, tenant_id, region_id, country_code, org_path, role, login, display_name, place_id) VALUES ($1,$2,$3,$4,$5,$6,$7,'Invented',$8)", [id, s.tenantId, s.regionId, s.countryCode, s.orgPath, role, id, place]); return id; };
const placeOf = async (id: string) => (await db.owner.query<{ place_id: string | null }>('SELECT place_id FROM people WHERE id = $1', [id])).rows[0]!.place_id;
/** An offer from the first source to the first destination, approved and sent. */
const sent = async () => { const id = await newOffer(db, a.scope); await addResult(db, a.scope, id, 1, 'ALLOW', [LINE]); await setFacts(db, a.scope, id, 'IN_REVIEW', 1, [LINE]); await approve(db, a.scope, id, 1, a.dispatcher); await setFacts(db, a.scope, id, 'OFFERED', 1, [LINE], { approval: { factsVersion: 1 } }); return id; };
before(async () => {
  db = await freshDb(); a = await seed(db); b = await seed(db); gb = await seed(db, { country: 'GB' }); area2 = await seed(db, { tenantId: a.scope.tenantId, regionId: a.scope.regionId, path: 'eg.city.b' });
  source2 = await party(a.scope, 'donor'); dest2 = await party(a.scope, 'receiver');
  Object.assign(who, { donor: scopeOf(a.scope, a.donorPerson), donor2: scopeOf(a.scope, await person(a.scope, 'donor', source2)), charity: scopeOf(a.scope, a.charityPerson), charity2: scopeOf(a.scope, await person(a.scope, 'charity', dest2)) });
});
after(() => db.close());

test('a donor and a charity person find only the offers of their own place, with a query that asks for all', async () => {
  const id = await sent(), sees = async (s: DbScope) => (await run(s, 'SELECT id FROM offers')).rows.some((r) => r.id === id);
  assert.deepEqual([await sees(who.donor), await sees(who.donor2), await sees(who.charity), await sees(who.charity2)], [true, false, true, false]);
  assert.equal(await sees(a.scope), true, 'a dispatcher works for the whole area'); assert.equal(await sees(scopeOf(a.scope, a.volunteer)), true);
  for (const x of [b, gb, area2]) for (const p of [x.donorPerson, x.charityPerson, x.dispatcher]) { assert.equal(await sees(scopeOf(x.scope, p)), false, 'another organisation, country or area'); assert.equal(await sees(scopeOf(a.scope, p)), p !== area2.dispatcher ? false : true); }
});
test('a charity sees nothing before the approval, straight in the database too', async () => {
  const id = await newOffer(db, a.scope); assert.equal((await run(who.charity, 'SELECT 1 FROM offers WHERE id = $1', [id])).rowCount, 0); assert.equal((await run(who.donor, 'SELECT 1 FROM offers WHERE id = $1', [id])).rowCount, 1);
});
test('nobody moves an offer of another place, and nobody takes one over', async () => {
  const id = await sent();
  for (const s of [who.donor2, who.charity2]) assert.equal((await run(s, "UPDATE offers SET due_at = now() WHERE id = $1", [id])).rowCount, 0);
  await assert.rejects(run(who.charity, "UPDATE offers SET status = 'IN_REVIEW', facts_version = 2, state = state || jsonb_build_object('receiverId', $2::text) WHERE id = $1", [id, dest2]), /row-level security/);
  await assert.rejects(run(who.donor2, "INSERT INTO offers (id, tenant_id, region_id, country_code, org_path, client_key, status, state) VALUES ($1,$2,$3,$4,$5,$6,'CAPTURED',$7)", [randomUUID(), a.scope.tenantId, a.scope.regionId, 'EG', a.scope.orgPath, randomUUID(), { lines: [], donorId: a.donorParty, receiverId: null }]), /row-level security/);
  await assert.rejects(run(a.scope, "UPDATE offers SET state = state || jsonb_build_object('donorId', $2::text) WHERE id = $1", [id, source2]), /another scope/);
});
test('someone who is unknown, closed or has no place sees no offer', async () => {
  const id = await sent(), sees = async (userId: string) => (await run(scopeOf(a.scope, userId), 'SELECT 1 FROM offers WHERE id = $1', [id])).rowCount;
  assert.equal(await sees(randomUUID()), 0); const lost = await person(a.scope, 'donor'); assert.equal(await placeOf(lost), null, 'there are two sources, so nobody guesses'); assert.equal(await sees(lost), 0);
  const gone = await person(a.scope, 'dispatcher'); assert.equal(await sees(gone), 1); await db.owner.query('UPDATE people SET closed_at = now() WHERE id = $1', [gone]); assert.equal(await sees(gone), 0);
});
test('a new destination needs a new version, its own result and its own approval', async () => {
  const other = { receiverId: dest2 }, id = await newOffer(db, a.scope); await addResult(db, a.scope, id, 1, 'ALLOW', [LINE]); await setFacts(db, a.scope, id, 'IN_REVIEW', 1, [LINE]); await approve(db, a.scope, id, 1, a.dispatcher);
  await assert.rejects(setFacts(db, a.scope, id, 'OFFERED', 1, [LINE], other), /new facts version/);
  await addResult(db, a.scope, id, 2, 'ALLOW', [LINE]); // judged for the first destination
  await assert.rejects(setFacts(db, a.scope, id, 'OFFERED', 2, [LINE], other), /no ALLOW result for these exact facts/);
  await withScope(db.rules, a.scope, (c) => c.query("INSERT INTO rule_results (offer_id, tenant_id, region_id, country_code, facts_version, facts, decision, report, pack_id, pack_version, destination_id) VALUES ($1,$2,$3,'EG',3,$4,'ALLOW',$5,'p','1',$6)", [id, a.scope.tenantId, a.scope.regionId, JSON.stringify([LINE]), { lines: [{ lineId: 'l1', decision: 'ALLOW' }] }, dest2]));
  await assert.rejects(setFacts(db, a.scope, id, 'OFFERED', 3, [LINE], other), /no dispatcher approval/);
  await setFacts(db, a.scope, id, 'IN_REVIEW', 3, [LINE], other);
  await assert.rejects(run(a.scope, "INSERT INTO approvals (offer_id, tenant_id, region_id, country_code, facts_version, dispatcher_id, destination_id) VALUES ($1,$2,$3,'EG',3,$4,$5)", [id, a.scope.tenantId, a.scope.regionId, a.dispatcher, a.receiver]), /judged another destination/);
  await approve(db, a.scope, id, 3, a.dispatcher); await setFacts(db, a.scope, id, 'OFFERED', 3, [LINE], other);
  await setFacts(db, a.scope, id, 'ACCEPTED', 3, [LINE], other); await assert.rejects(setFacts(db, a.scope, id, 'CLAIMED', 4, [LINE], { receiverId: a.receiver }), /no ALLOW result/);
});
test('an ALLOW names a destination of the same area, and never a source', async () => {
  for (const to of [area2.receiver, gb.receiver, source2, null]) {
    const id = await newOffer(db, a.scope); await db.owner.query('ALTER TABLE offers DISABLE TRIGGER guard_offer'); await db.owner.query("UPDATE offers SET state = state || jsonb_build_object('receiverId', $2::text) WHERE id = $1", [id, to]); await db.owner.query('ALTER TABLE offers ENABLE TRIGGER guard_offer');
    await assert.rejects(addResult(db, a.scope, id, 1, 'ALLOW', [LINE]), /destination of the same area/); await addResult(db, a.scope, id, 1, 'HOLD', [LINE]);
  }
});
test('only an admin gives a person a place, of the right side and the right branch', async () => {
  const admin = scopeOf(a.scope, await person(a.scope, 'admin')), p = await person(a.scope, 'donor', source2), set = (s: DbScope, to: string) => run(s, 'UPDATE people SET place_id = $2 WHERE id = $1', [p, to]);
  for (const to of [dest2, area2.donorParty, b.donorParty]) await assert.rejects(set(admin, to), /not a place of this branch/);
  const session = async () => (await db.owner.query('SELECT session_no FROM people WHERE id = $1', [p])).rows[0].session_no, was = await session(); await set(admin, a.donorParty); assert.equal(await placeOf(p), a.donorParty); assert.equal(await session(), was + 1);
  await assert.rejects(set(scopeOf(a.scope, p), source2), /their own role/); for (const s of [a.scope, scopeOf(a.scope, a.volunteer)]) assert.equal((await set(s, source2)).rowCount, 0);
  await run(admin, "UPDATE people SET role = 'volunteer' WHERE id = $1", [p]); assert.equal(await placeOf(p), null);
  const last = (await db.owner.query("SELECT delta FROM audit_log WHERE action = 'person_changed' ORDER BY seq DESC LIMIT 1")).rows[0].delta; assert.deepEqual(Object.keys(last.changed), ['role', 'place_id']);
  const alone = await person(area2.scope, 'charity'); assert.equal(await placeOf(alone), area2.receiver, 'with one destination nobody has to choose');
});
test('only an admin adds or closes a place, and types and foods come from the lists', async () => {
  const admin = scopeOf(a.scope, await person(a.scope, 'admin')), add = (s: DbScope, type: string, accepts: string[], opens: string | null = null, kind = 'receiver') => run(s, "INSERT INTO parties (id, tenant_id, region_id, country_code, org_path, kind, name, lat, lng, cell, closes_local, place_type, accepts, opens_local) VALUES ($1,$2,$3,'EG',$4,$5,'Invented',31.2,29.9,'x','20:00',$6,$7,$8)", [randomUUID(), a.scope.tenantId, a.scope.regionId, area2.scope.orgPath, kind, type, accepts, opens]);
  await assert.rejects(add(admin, 'charity', []), /row-level security/, 'another area');
  const own = scopeOf(area2.scope, await person(area2.scope, 'admin')); await assert.rejects(add(scopeOf(area2.scope, area2.dispatcher), 'charity', []), /row-level security/);
  await assert.rejects(add(own, 'bakery', []), /check constraint/); await assert.rejects(add(own, 'charity', ['gold']), /check constraint/); await assert.rejects(add(own, 'charity', [], '21:00'), /check constraint/);
  for (const s of [who.donor, who.charity, a.scope]) assert.equal((await run(s, 'UPDATE parties SET closed_at = now()')).rowCount, 0);
  const mine = await party(area2.scope, 'receiver'); assert.equal((await run(own, 'UPDATE parties SET closed_at = now() WHERE id = $1', [mine])).rowCount, 1); assert.equal((await run(own, 'UPDATE parties SET closed_at = now() WHERE id = $1', [dest2])).rowCount, 0);
});
test('people served is a number from the destination itself, after it signed, and stays', async () => {
  const id = await sent(), count = (s: DbScope, n: unknown, by = s.userId) => run(s, "INSERT INTO served (offer_id, tenant_id, region_id, country_code, people, by) VALUES ($1,$2,$3,$4,$5,$6)", [id, s.tenantId, s.regionId, s.countryCode, n, by]);
  await assert.rejects(count(who.charity, 12), /row-level security/, 'not before the receipt');
  for (const s of ['ACCEPTED', 'CLAIMED']) await setFacts(db, a.scope, id, s, 1, [LINE], { approval: { factsVersion: 1 } });
  await carry(db, a.scope, id, 1, [LINE], { approval: { factsVersion: 1 } });
  await count(who.charity, 12); await count(who.charity, 14);
  for (const s of [who.charity2, who.donor, a.scope, scopeOf(gb.scope, gb.charityPerson)]) await assert.rejects(count(s, 5), /row-level security|foreign key/);
  await assert.rejects(count(who.charity, 5, a.dispatcher), /row-level security/); for (const bad of [-1, 10_001]) await assert.rejects(count(who.charity, bad), /check constraint/); await assert.rejects(count(who.charity, 'the family on the corner'), /invalid input/);
  const seen = async (s: DbScope) => (await run(s, 'SELECT people FROM served ORDER BY id')).rows.map((r) => r.people); assert.deepEqual(await seen(who.charity), [12, 14]); assert.deepEqual(await seen(a.scope), [12, 14]); assert.deepEqual(await seen(who.charity2), []); assert.deepEqual(await seen(scopeOf(area2.scope, area2.dispatcher)), []);
  await assert.rejects(run(who.charity, 'DELETE FROM served'), /permission denied/); await assert.rejects(db.owner.query('DELETE FROM served'), /append only/);
  assert.deepEqual((await db.owner.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'served' AND data_type IN ('text', 'jsonb', 'character varying')")).rows.map((r) => r.column_name), ['country_code']);
});
test('people from before get the only place there is, and nobody is guessed a place where there are two', async () => {
  // The file runs again on a copy of the tables as they were, so what it fills in is what it would have filled in.
  const sql = await readFile(new URL('../migrations/017_places.sql', import.meta.url), 'utf8'), fill = sql.slice(sql.indexOf('UPDATE people p SET place_id'), sql.indexOf('GRANT INSERT (place_id)'));
  const c = new pg.Client({ connectionString: db.url }); await c.connect();
  try {
    await c.query("BEGIN; SET LOCAL session_replication_role = 'replica'; UPDATE people SET place_id = NULL"); await c.query(fill);
    const of = async (id: string) => (await c.query('SELECT place_id FROM people WHERE id = $1', [id])).rows[0].place_id;
    assert.deepEqual([await of(gb.donorPerson), await of(gb.charityPerson), await of(gb.dispatcher)], [gb.donorParty, gb.receiver, null]); assert.deepEqual([await of(a.donorPerson), await of(a.charityPerson)], [null, null]);
  } finally { await c.query('ROLLBACK'); await c.end(); }
});
