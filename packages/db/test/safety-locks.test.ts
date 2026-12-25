import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { withScope } from '../src/index.ts';
import { addResult, approve, freshDb, LINE, newOffer, seed, setFacts, type Db, type Seeded } from './helpers.ts';

let db: Db, a: Seeded;
before(async () => { db = await freshDb(); a = await seed(db); });
after(() => db.close());
const reviewed = async (decision = 'ALLOW', lines: (typeof LINE)[] = [LINE]) => { const id = await newOffer(db, a.scope); await addResult(db, a.scope, id, 1, decision, lines); await setFacts(db, a.scope, id, decision === 'ALLOW' ? 'IN_REVIEW' : decision === 'HOLD' ? 'ON_HOLD' : 'BLOCKED', 1, lines); return id; };

test('the full path is accepted when the rules and a dispatcher agree', async () => {
  const id = await reviewed(); await approve(db, a.scope, id, 1, a.dispatcher);
  for (const s of ['OFFERED', 'ACCEPTED', 'CLAIMED', 'PICKED_UP', 'RECEIVED']) await setFacts(db, a.scope, id, s, 1, [LINE]);
});
test('no approval, no dispatch', async () => assert.rejects(setFacts(db, a.scope, await reviewed(), 'OFFERED', 1, [LINE]), /no dispatcher approval/));
test('a HOLD or BLOCK result cannot be approved', async () => { for (const d of ['HOLD', 'BLOCK']) await assert.rejects(approve(db, a.scope, await reviewed(d), 1, a.dispatcher), /no ALLOW result/); });
test('a blocked offer cannot move anywhere', async () => { const id = await reviewed('BLOCK'); for (const s of ['IN_REVIEW', 'OFFERED', 'ON_HOLD', 'CAPTURED']) await assert.rejects(setFacts(db, a.scope, id, s, 2, [LINE]), /cannot move/); });
test('statuses cannot be skipped', async () => assert.rejects(setFacts(db, a.scope, await reviewed(), 'CLAIMED', 1, [LINE]), /cannot move/));
test('facts swapped after the check are caught', async () => {
  const id = await reviewed(); await approve(db, a.scope, id, 1, a.dispatcher);
  await assert.rejects(setFacts(db, a.scope, id, 'OFFERED', 1, [{ ...LINE, quantity: 400 }]), /new facts version/);
  await assert.rejects(setFacts(db, a.scope, id, 'OFFERED', 2, [{ ...LINE, quantity: 400 }]), /no ALLOW result/);
});
test('facts changed after the approval need a new approval, at every later step', async () => {
  const id = await reviewed(); await approve(db, a.scope, id, 1, a.dispatcher); await setFacts(db, a.scope, id, 'OFFERED', 1, [LINE]);
  const more = [{ ...LINE, quantity: 400 }]; await addResult(db, a.scope, id, 2, 'ALLOW', more);
  await assert.rejects(setFacts(db, a.scope, id, 'ACCEPTED', 2, more), /no dispatcher approval/);
  await setFacts(db, a.scope, id, 'ACCEPTED', 1, [LINE]); await setFacts(db, a.scope, id, 'CLAIMED', 1, [LINE]);
  await assert.rejects(setFacts(db, a.scope, id, 'PICKED_UP', 2, more), /no dispatcher approval/);
  await addResult(db, a.scope, id, 3, 'ALLOW', [LINE]); await setFacts(db, a.scope, id, 'PICKED_UP', 3, [LINE]); // checked at the door, nothing changed
});
test('whoever stated the facts cannot sign the approval', async () => {
  const id = await reviewed(); await withScope(db.app, a.scope, (c) => c.query("UPDATE offers SET state = state || jsonb_build_object('confirmedBy', jsonb_build_object('userId', $2::text)) WHERE id = $1", [id, a.dispatcher]));
  await assert.rejects(approve(db, a.scope, id, 1, a.dispatcher), /cannot approve them/);
  const settled = await newOffer(db, a.scope); await addResult(db, a.scope, settled, 1, 'ALLOW', [LINE]); await setFacts(db, a.scope, settled, 'IN_REVIEW', 1, [LINE], { warnings: [{ id: 'w1', resolvedBy: a.dispatcher }] });
  await assert.rejects(approve(db, a.scope, settled, 1, a.dispatcher), /cannot approve them/);
  const unsaid = await newOffer(db, a.scope); await addResult(db, a.scope, unsaid, 1, 'ALLOW', [LINE]); await setFacts(db, a.scope, unsaid, 'IN_REVIEW', 1, [LINE], { confirmedBy: null });
  await assert.rejects(approve(db, a.scope, unsaid, 1, a.dispatcher), /nobody has stated/);
});
test('a status cannot change without an event, and an event cannot name another person', async () => {
  const id = await newOffer(db, a.scope), s = a.scope;
  await assert.rejects(withScope(db.app, s, (c) => c.query("UPDATE offers SET status='CANCELLED' WHERE id=$1", [id])), /without an event/);
  await assert.rejects(withScope(db.app, s, (c) => c.query("INSERT INTO offer_events VALUES ($1,1,$2,$3,$4,now(),'dispatch_approved','CAPTURED','CAPTURED','human',$5,'HUMAN','{}')", [id, s.tenantId, s.regionId, s.countryCode, { kind: 'human', role: 'dispatcher', userId: a.donorPerson }])), /signed in/);
});
test('a run without a receipt ends only with a reason and a dispatcher', async () => {
  const id = await reviewed(); await approve(db, a.scope, id, 1, a.dispatcher);
  for (const s of ['OFFERED', 'ACCEPTED', 'CLAIMED', 'PICKED_UP']) await setFacts(db, a.scope, id, s, 1, [LINE]);
  const end = (closure: object | null, s = a.scope) => setFacts(db, s, id, 'CANCELLED', 1, [LINE], { closure });
  await assert.rejects(end(null), /ends with a reason/); await assert.rejects(end({ userId: a.dispatcher, reason: 'whatever' }), /ends with a reason/);
  await assert.rejects(end({ userId: a.donorPerson, reason: 'no_answer' }), /only a dispatcher/); await assert.rejects(end({ userId: a.donorPerson, reason: 'no_answer' }, { ...a.scope, userId: a.donorPerson }), /only a dispatcher/);
  await end({ userId: a.dispatcher, reason: 'no_answer' });
});
test('the timer sees when an offer is due, and nothing in it', async () => {
  const id = await newOffer(db, a.scope), closed = await newOffer(db, a.scope); await db.owner.query('UPDATE offers SET due_at = now() WHERE id = $1', [id]);
  const seen = (await db.timer.query('SELECT id FROM offers')).rows.map((r) => r.id); assert.ok(seen.includes(id)); assert.ok(!seen.includes(closed));
  for (const q of ['SELECT state FROM offers', 'SELECT client_key FROM offers', 'UPDATE offers SET due_at = NULL', 'SELECT 1 FROM people']) await assert.rejects(db.timer.query(q), /permission denied/);
});
test('the app role cannot write a rule result, and neither can the model role', async () => {
  const id = await newOffer(db, a.scope);
  for (const r of ['app', 'ai'] as const) await assert.rejects(addResult(db, a.scope, id, 1, 'ALLOW', [LINE], r), /permission denied/);
});
test('even the rules role cannot store ALLOW for unsafe or unknown facts', async () => {
  for (const bad of [{ servedBefore: true }, { homeMade: true }, { spoilage: ['mould'] }, { fillings: ['cheese'] }, { needsChilling: true }, { packagingDamaged: true }, { leftUnattended: true }, { allergens: null }, { bakedAt: null }, { quantity: null }, { quantity: 0 }, { servedBefore: null }, { spoilage: null }])
    await assert.rejects(addResult(db, a.scope, await newOffer(db, a.scope), 1, 'ALLOW', [{ ...LINE, ...bad } as typeof LINE]), /facts an ALLOW needs/, JSON.stringify(bad));
});
const FOODS = {
  cooked: { ...LINE, itemCode: 'cooked_meal', fillings: null, needsChilling: null, storage: 'hot', temperatureC: 65 }, produce: { ...LINE, itemCode: 'fruit', fillings: null, needsChilling: null, bakedAt: null, homeMade: null, servedBefore: null },
  cut: { ...LINE, itemCode: 'cut_produce', fillings: null, needsChilling: null, bakedAt: null, storage: 'fridge', temperatureC: 4 }, dairy: { ...LINE, itemCode: 'milk', fillings: null, needsChilling: null, bakedAt: null, storage: 'fridge', temperatureC: 4, pasteurised: true, printedDate: { kind: 'use_by', date: '2026-12-28' } },
  packaged: { ...LINE, itemCode: 'tinned_food', fillings: null, needsChilling: null, bakedAt: null, servedBefore: null, printedDate: { kind: 'best_before', date: '2028-01-01' } },
};
const store = async (facts: object) => addResult(db, a.scope, await newOffer(db, a.scope), 1, 'ALLOW', [facts as typeof LINE]);
test('the database knows the facts each kind of food needs, and refuses the rest', async () => {
  for (const f of Object.values(FOODS)) await store(f);
  await store({ ...FOODS.cooked, storage: 'room', temperatureC: null }); // the clock is the rules' work, the database only wants it stated
  const bad: [keyof typeof FOODS, object][] = [['cooked', { storage: null }], ['cooked', { temperatureC: 40 }], ['cooked', { temperatureC: null }], ['cooked', { bakedAt: null }], ['cooked', { storage: 'fridge', temperatureC: 12 }], ['cooked', { homeMade: true }], ['produce', { spoilage: ['mould'] }],
    ['cut', { storage: 'room' }], ['cut', { temperatureC: 9 }], ['dairy', { pasteurised: null }], ['dairy', { pasteurised: false }], ['dairy', { printedDate: null }], ['dairy', { printedDate: { kind: 'unreadable', date: null } }], ['dairy', { packaged: null }], ['dairy', { temperatureC: '4' }], ['packaged', { printedDate: null }], ['packaged', { packaged: false }], ['packaged', { packagingDamaged: true }]];
  for (const [k, over] of bad) await assert.rejects(store({ ...FOODS[k], ...over }), /facts an ALLOW needs/, `${k} ${JSON.stringify(over)}`);
  for (const itemCode of ['other', 'cream_cake', 'raw_meat', null]) await assert.rejects(store({ ...LINE, itemCode }), /facts an ALLOW needs/, String(itemCode));
});
test('only a dispatcher can sign, and only as themselves', async () => {
  const id = await reviewed();
  await assert.rejects(approve(db, { ...a.scope, userId: a.donorPerson }, id, 1, a.donorPerson), /only a dispatcher/);
  await assert.rejects(approve(db, { ...a.scope, userId: a.donorPerson }, id, 1, a.dispatcher), /signed by the person/);
});
test('results, approvals and history are append only, even for the owner', async () => {
  const id = await reviewed(); await approve(db, a.scope, id, 1, a.dispatcher);
  await assert.rejects(withScope(db.app, a.scope, (c) => c.query("UPDATE rule_results SET decision='ALLOW'")), /permission denied/);
  for (const t of ['rule_results', 'approvals', 'offer_events']) await assert.rejects(db.owner.query(`DELETE FROM ${t}`), /append only/);
});
test('the model role can add a reading and a cost, and cannot touch or read an offer', async () => {
  const id = await newOffer(db, a.scope), s = a.scope, v = [s.tenantId, s.regionId, s.countryCode];
  await withScope(db.ai, s, (c) => c.query("INSERT INTO extractions (offer_id, tenant_id, region_id, country_code, mode, prompt_version, trace) VALUES ($1,$2,$3,$4,'mock','v','{}')", [id, ...v]));
  await withScope(db.ai, s, (c) => c.query("INSERT INTO llm_costs (tenant_id, region_id, country_code, day, micro_usd, simulated) VALUES ($1,$2,$3,'2026-12-23',5,true)", v));
  for (const sql of ["UPDATE offers SET status='OFFERED'", 'SELECT * FROM offers', 'INSERT INTO approvals DEFAULT VALUES', 'DELETE FROM extractions', 'SELECT * FROM people']) await assert.rejects(withScope(db.ai, s, (c) => c.query(sql)), /permission denied/, sql);
});
test('history refuses a model as the author of a decision', async () => {
  const id = await newOffer(db, a.scope), s = a.scope;
  const add = (seq: number, type: string) => withScope(db.app, s, (c) => c.query("INSERT INTO offer_events VALUES ($1,$2,$3,$4,$5,now(),$6,'CAPTURED','CAPTURED','model','{\"kind\":\"model\"}','AI_AGENT','{}')", [id, seq, s.tenantId, s.regionId, s.countryCode, type]));
  await add(1, 'extraction_recorded'); await assert.rejects(add(2, 'dispatch_approved'), /check constraint/);
});
test('no column, setting or function in the schema is named like an override', async () => {
  const r = await db.owner.query("SELECT table_name || '.' || column_name AS n FROM information_schema.columns WHERE table_schema='public' UNION ALL SELECT proname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace LEFT JOIN pg_depend d ON d.objid=p.oid AND d.deptype='e' WHERE n.nspname='public' AND d.objid IS NULL");
  assert.deepEqual(r.rows.map((x) => x.n).filter((n: string) => /override|bypass|force|skip/i.test(n)), []);
});
test('an ALLOW for one set of facts does not cover another set with the same version number', async () => {
  const id = await newOffer(db, a.scope); await addResult(db, a.scope, id, 1, 'ALLOW', [LINE]); await setFacts(db, a.scope, id, 'IN_REVIEW', 1, [{ ...LINE, quantity: 400 }]); await approve(db, a.scope, id, 1, a.dispatcher);
  await assert.rejects(setFacts(db, a.scope, id, 'OFFERED', 1, [{ ...LINE, quantity: 400 }]), /exact facts/);
});
