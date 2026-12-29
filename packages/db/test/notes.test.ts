import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { withScope, type DbScope } from '../src/index.ts';
import { freshDb, newOffer, seed, type Db, type Seeded } from './helpers.ts';

let db: Db, eg: Seeded, offer: string, note: string;
const as = (s: Seeded, userId: string): DbScope => ({ ...s.scope, userId });
const COLUMNS = 'tenant_id, region_id, country_code, person_id, kind, offer_id, event_seq, at';
const values = (s: Seeded, person: string, id: string, seq: number) => [s.scope.tenantId, s.scope.regionId, s.scope.countryCode, person, id, seq];
const add = async (s: Seeded, person: string, id: string, seq: number) => (await db.owner.query<{ id: string }>(`INSERT INTO notifications (${COLUMNS}) VALUES ($1,$2,$3,$4,'approve',$5,$6,now()) RETURNING id`, values(s, person, id, seq))).rows[0]!.id;
const sees = async (s: DbScope) => (await withScope(db.app, s, (c) => c.query('SELECT id FROM notifications'))).rowCount;
const marks = async (s: DbScope, id = note) => (await withScope(db.app, s, (c) => c.query('UPDATE notifications SET read_at = now() WHERE id = $1', [id]))).rowCount;
before(async () => { db = await freshDb(); eg = await seed(db); offer = await newOffer(db, eg.scope); note = await add(eg, eg.dispatcher, offer, 1); });
after(async () => { await db.close(); });

test('a note is read and marked by its own person, and by nobody of the same area, another area or another country', async () => {
  const area = await seed(db, { tenantId: eg.scope.tenantId, regionId: eg.scope.regionId, path: 'eg.city.b' }), gb = await seed(db, { country: 'GB' }), leeds = await seed(db, { country: 'GB', tenantId: eg.scope.tenantId });
  for (const [who, s] of [['a colleague', as(eg, eg.volunteer)], ['the donor', as(eg, eg.donorPerson)], ['another area', as(area, area.dispatcher)], ['another organisation', as(gb, gb.dispatcher)], ['another country of the same one', as(leeds, leeds.dispatcher)], ['the service', as(eg, '00000000-0000-0000-0000-000000000000')]] as const) { assert.equal(await sees(s), 0, who); assert.equal(await marks(s), 0, who); }
  assert.equal(await sees({ ...as(eg, eg.dispatcher), countryCode: 'GB' }), 0);
  assert.equal(await sees(as(eg, eg.dispatcher)), 1); assert.equal(await marks(as(eg, eg.dispatcher)), 1);
});
test('a note goes out of sight with what it is about, for somebody who has moved to another area', async () => {
  await db.owner.query("UPDATE people SET org_path = 'eg.city.b' WHERE id = $1", [eg.dispatcher]); assert.equal(await sees({ ...as(eg, eg.dispatcher), orgPath: 'eg.city.b' }), 0);
  await db.owner.query("UPDATE people SET org_path = 'eg.city.a' WHERE id = $1", [eg.dispatcher]); assert.equal(await sees(as(eg, eg.dispatcher)), 1);
});
test('no service writes a note or changes what it says, and only the timer deletes', async () => {
  const s = as(eg, eg.dispatcher);
  for (const role of ['app', 'ai', 'rules'] as const) await assert.rejects(withScope(db[role], s, (c) => c.query(`INSERT INTO notifications (${COLUMNS}) VALUES ($1,$2,$3,$4,'approve',$5,$6,now())`, values(eg, eg.dispatcher, offer, 9))), /permission denied/);
  for (const sql of ["UPDATE notifications SET state = 'SENT'", 'UPDATE notifications SET person_id = NULL', 'DELETE FROM notifications', 'SELECT delete_old_notes()']) await assert.rejects(withScope(db.app, s, (c) => c.query(sql)), /permission denied/, sql);
  await assert.rejects(db.timer.query('SELECT * FROM notifications'), /permission denied/);
});
test('a person has one note for a step, and the row has no room for words', async () => {
  await assert.rejects(add(eg, eg.dispatcher, offer, 1), /one_note_a_step/);
  await assert.rejects(db.owner.query("UPDATE notifications SET kind = 'joining' WHERE id = $1", [note]), /about_one_thing/); await assert.rejects(db.owner.query("UPDATE notifications SET kind = '40 loaves' WHERE id = $1", [note]), /check constraint/);
  const free = (await db.owner.query<{ c: string }>("SELECT column_name AS c FROM information_schema.columns WHERE table_name = 'notifications' AND data_type IN ('text', 'jsonb') ORDER BY 1")).rows.map((r) => r.c); assert.deepEqual(free, ['country_code', 'kind', 'state']);
});
test('a note is deleted after 30 days, read or not, and a newer one stays', async () => {
  const old = await add(eg, eg.volunteer, offer, 2), left = async (id: string) => (await db.owner.query('SELECT 1 FROM notifications WHERE id = $1', [id])).rowCount;
  assert.equal((await db.owner.query("SELECT 1 FROM notifications WHERE id = $1 AND delete_after BETWEEN now() + interval '29 days' AND now() + interval '30 days'", [old])).rowCount, 1);
  await db.owner.query('UPDATE notifications SET delete_after = now() WHERE id = $1', [old]);
  assert.equal((await db.timer.query('SELECT delete_old_notes() AS n')).rows[0].n, 1); assert.deepEqual([await left(old), await left(note)], [0, 1]);
});
