import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { withScope, type DbScope } from '../src/index.ts';
import { freshDb, newOffer, seed, type Db } from './helpers.ts';

let db: Db;
before(async () => { db = await freshDb(); });
after(async () => { await db.close(); });
const COLUMNS = 'offer_id, tenant_id, region_id, country_code, mode, prompt_version, extraction, trace';
const read = (s: DbScope, id: string) => withScope(db.ai, s, (c) => c.query(`INSERT INTO extractions (${COLUMNS}) VALUES ($1,$2,$3,$4,'mock','v','{}','{}')`, [id, s.tenantId, s.regionId, s.countryCode]));
const age = (id: string, days: number) => db.owner.query('UPDATE extractions SET created_at = now() - make_interval(days => $2), delete_after = now() - make_interval(days => $2) + interval \'30 days\' WHERE offer_id = $1', [id, days]);
const count = async (id: string) => (await db.owner.query('SELECT 1 FROM extractions WHERE offer_id = $1', [id])).rowCount;

test('a reading is deleted after 30 days in every country, a newer one stays, and the offer still opens', async () => {
  const eg = await seed(db), gb = await seed(db, { country: 'GB' }), old = [await newOffer(db, eg.scope), await newOffer(db, gb.scope)], young = await newOffer(db, eg.scope);
  for (const [s, id] of [[eg, old[0]], [gb, old[1]], [eg, young]] as const) await read(s.scope, id!);
  await age(old[0]!, 31); await age(old[1]!, 30); await age(young, 29);
  assert.equal((await db.timer.query('SELECT delete_old_readings() AS n')).rows[0].n, 2);
  assert.deepEqual([await count(old[0]!), await count(old[1]!), await count(young)], [0, 0, 1]);
  assert.equal((await withScope(db.app, eg.scope, (c) => c.query('SELECT state FROM offers WHERE id = $1', [old[0]]))).rowCount, 1);
  assert.equal((await db.timer.query('SELECT delete_old_readings() AS n')).rows[0].n, 0);
});
test('a reading gets its date by itself, and no reader can ask to be kept longer', async () => {
  const s = (await seed(db)).scope, id = await newOffer(db, s); await read(s, id);
  assert.equal((await db.owner.query("SELECT delete_after = created_at + interval '30 days' AS ok FROM extractions WHERE offer_id = $1", [id])).rows[0].ok, true);
  await assert.rejects(withScope(db.ai, s, (c) => c.query(`INSERT INTO extractions (${COLUMNS}, delete_after) VALUES ($1,$2,$3,$4,'mock','v','{}','{}', now() + interval '31 days')`, [id, s.tenantId, s.regionId, s.countryCode])), /kept_30_days/);
});
test('only the timer deletes, only through that function, and it still reads no reading', async () => {
  const s = (await seed(db)).scope;
  for (const role of ['app', 'ai', 'rules', 'audit'] as const) await assert.rejects(withScope(db[role], s, (c) => c.query('SELECT delete_old_readings()')), /permission denied/);
  for (const role of ['app', 'ai'] as const) await assert.rejects(withScope(db[role], s, (c) => c.query('DELETE FROM extractions')), /permission denied/);
  for (const sql of ['DELETE FROM extractions', 'SELECT * FROM extractions']) await assert.rejects(db.timer.query(sql), /permission denied/);
});
