import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { withScope, type DbScope } from '../src/index.ts';
import { addResult, freshDb, LINE, newOffer, seed, type Db, type Seeded } from './helpers.ts';

let db: Db, a: Seeded, b: Seeded, a2: Seeded;
before(async () => { db = await freshDb(); a = await seed(db); b = await seed(db); a2 = await seed(db, { tenantId: a.scope.tenantId, country: 'GB', path: 'gb.city.a' }); });
after(() => db.close());

const event = (s: DbScope, offer: string, seq: number, type: string, detail: object, actor: object = { kind: 'human', role: 'dispatcher', userId: s.userId }) => withScope(db.app, s, (c) => c.query("INSERT INTO offer_events (offer_id, seq, tenant_id, region_id, country_code, at, type, from_status, to_status, actor_kind, actor, attribution, detail) VALUES ($1,$2,$3,$4,$5,now(),$6,'IN_REVIEW','OFFERED','human',$7,'HUMAN',$8)", [offer, seq, s.tenantId, s.regionId, s.countryCode, type, actor, detail]));
const rows = (s: DbScope, pool = db.audit) => withScope(pool, s, async (c) => (await c.query('SELECT * FROM audit_log ORDER BY seq')).rows);
const check = (s: DbScope) => withScope(db.audit, s, async (c) => (await c.query('SELECT * FROM audit_check()')).rows);

test('a decision writes its own entry, linked to the one before', async () => {
  const o = await newOffer(db, a.scope); await event(a.scope, o, 1, 'dispatch_approved', { factsVersion: 1 }); await event(a.scope, o, 2, 'charity_accepted', { quantities: { l1: 5 } });
  const [x, y] = (await rows(a.scope)).slice(-2);
  assert.equal(x.action, 'dispatch_approved'); assert.equal(x.actor_id, a.dispatcher); assert.deepEqual(x.delta, { factsVersion: 1, from: 'IN_REVIEW', to: 'OFFERED' });
  assert.equal(y.prev_hash, x.hash); assert.match(y.hash, /^[0-9a-f]{64}$/); assert.deepEqual(await check(a.scope), []);
});
test('one chain runs through all regions of a tenant, and a region sees only its own part', async () => {
  await event(a2.scope, await newOffer(db, a2.scope), 1, 'dispatch_approved', {}); await event(a.scope, await newOffer(db, a.scope), 1, 'dispatch_approved', {});
  const all = await rows(a.scope); assert.deepEqual(all.map((r) => Number(r.seq)), all.map((_, i) => i + 1)); assert.deepEqual(await check(a.scope), []);
  assert.ok((await rows(a2.scope, db.app)).every((r) => r.country_code === 'GB')); assert.ok(all.some((r) => r.country_code === 'EG') && all.some((r) => r.country_code === 'GB'));
});
test('another tenant sees none of it', async () => { assert.deepEqual(await rows(b.scope), []); assert.deepEqual(await rows(b.scope, db.app), []); assert.equal((await db.audit.query('SELECT 1 FROM audit_log')).rowCount, 0); });
test('names, messages, phones and codes are left out, whatever the event holds', async () => {
  await event(a.scope, await newOffer(db, a.scope), 1, 'facts_confirmed', { decision: 'ALLOW', message: 'call Mona', phone: '+201005550123', code: '4271', name: 'Mona', codeHash: 'x' });
  assert.deepEqual(Object.keys((await rows(a.scope)).at(-1).delta).sort(), ['decision', 'from', 'to']);
});
test('nobody can change or delete an entry, the owner included', async () => {
  for (const q of ['UPDATE audit_log SET action = action', 'DELETE FROM audit_log', 'TRUNCATE audit_log']) {
    await assert.rejects(db.owner.query(q), /append only/); for (const p of [db.app, db.rules, db.ai, db.audit]) await assert.rejects(p.query(q), /permission denied/);
  }
  await assert.rejects(withScope(db.app, a.scope, (c) => c.query("SELECT audit_append($1,$2,'EG','x','human',null,null,null,'{}')", [a.scope.tenantId, a.scope.regionId])), /permission denied/);
  await assert.rejects(withScope(db.app, a.scope, (c) => c.query('UPDATE audit_heads SET seq = 0')), /permission denied/);
});
test('the check finds a changed, a removed and a cut-off entry', async () => {
  const s = (await seed(db)).scope, o = await newOffer(db, s); for (let i = 1; i <= 4; i++) await event(s, o, i, 'dispatch_approved', { factsVersion: i });
  const tamper = async (sql: string) => { await db.owner.query('ALTER TABLE audit_log DISABLE TRIGGER append_only'); await db.owner.query(sql, [s.tenantId]); await db.owner.query('ALTER TABLE audit_log ENABLE TRIGGER append_only'); return (await check(s))[0]; };
  assert.deepEqual(await check(s), []);
  assert.equal((await tamper("DELETE FROM audit_log WHERE tenant_id = $1 AND seq = 4")).problem, 'the newest entry is missing');
  assert.deepEqual(await tamper(`UPDATE audit_log SET delta = '{"factsVersion": 9}' WHERE tenant_id = $1 AND seq = 2`), { seq: '2', problem: 'was changed' });
  assert.deepEqual(await tamper('DELETE FROM audit_log WHERE tenant_id = $1 AND seq = 2'), { seq: '3', problem: 'an entry before this one is missing' });
  const t = (await seed(db)).scope; await event(t, await newOffer(db, t), 1, 'dispatch_approved', {}); await db.owner.query('DELETE FROM audit_heads WHERE tenant_id = $1', [t.tenantId]);
  assert.equal((await check(t))[0].problem, 'the record of the newest entry is missing');
});
test('a new version of the rules is written once', async () => {
  const s = (await seed(db)).scope; for (const v of [1, 1]) await addResult(db, s, await newOffer(db, s), v, 'HOLD', [LINE]);
  const r = (await rows(s)).filter((x) => x.action === 'rules_changed'); assert.equal(r.length, 1); assert.deepEqual(r[0].delta, { to: 'p 1' });
});
test('entries written at the same moment still make one chain', async () => {
  const s = (await seed(db)).scope, ids = await Promise.all(Array.from({ length: 8 }, () => newOffer(db, s, randomUUID())));
  await Promise.all(ids.map((o) => event(s, o, 1, 'dispatch_approved', {}))); assert.equal((await rows(s)).length, 8); assert.deepEqual(await check(s), []);
});
