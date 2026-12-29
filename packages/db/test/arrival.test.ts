import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { withScope, type DbScope } from '../src/index.ts';
import { addArrival, addResult, approve, freshDb, LINE, newOffer, PICKED, pickedUp, seed, setFacts, signed, type Db, type Seeded } from './helpers.ts';

let db: Db, gb: Seeded, us: Seeded, area2: Seeded, eg: Seeded;
const run = (s: DbScope, sql: string, v: unknown[] = []) => withScope(db.app, s, (c) => c.query(sql, v));
const as = (s: DbScope, userId: string): DbScope => ({ ...s, userId });
const COLD = { ...LINE, lineId: 'l2', itemCode: 'cooked_meal', keptAs: 'chilled', tempC: 4, tempAt: '2026-12-23T04:00:00.000Z', minutesOut: 0, printedDate: { kind: 'use_by', date: '2026-12-23' } }, BOTH = [LINE, COLD];
const APPROVED = { approval: { factsVersion: 1 }, timeZone: 'Europe/London' }, COUNTS = { l1: 20, l2: 10 };
const at = (minutes: number) => new Date(Date.parse(PICKED) + minutes * 60_000).toISOString(), OK = { l1: 'ALLOW', l2: 'ALLOW' } as const, LATE = { l1: 'ALLOW', l2: 'BLOCK' } as const;
/** Bread and a cold meal that a volunteer has picked up at noon. */
const onTheWay = async (a = gb, lines: (typeof LINE)[] = BOTH as (typeof LINE)[]): Promise<string> => {
  const id = await newOffer(db, a.scope); await addResult(db, a.scope, id, 1, 'ALLOW', lines); await setFacts(db, a.scope, id, 'IN_REVIEW', 1, lines); await approve(db, a.scope, id, 1, a.dispatcher);
  for (const s of ['OFFERED', 'ACCEPTED', 'CLAIMED']) await setFacts(db, a.scope, id, s, 1, lines, APPROVED); await setFacts(db, a.scope, id, 'PICKED_UP', 1, lines, { ...APPROVED, ...pickedUp(COUNTS) }); return id;
};
const sign = (id: string, state: object, status = 'RECEIVED', a = gb) => setFacts(db, a.scope, id, status, 1, BOTH, { ...APPROVED, ...state });
before(async () => { db = await freshDb(); gb = await seed(db, { country: 'GB' }); us = await seed(db, { country: 'US' }); eg = await seed(db); area2 = await seed(db, { tenantId: gb.scope.tenantId, regionId: gb.scope.regionId, country: 'GB', path: 'gb.city.b' }); });
after(() => db.close());

test('nothing is received without an arrival result for exactly that time', async () => {
  const id = await onTheWay(), t = at(20);
  await assert.rejects(sign(id, pickedUp(COUNTS)), /no arrival result/); await assert.rejects(sign(id, signed(COUNTS, t, OK, COUNTS)), /no arrival result/);
  await addArrival(db, gb.scope, id, t, OK); await assert.rejects(sign(id, signed(COUNTS, at(10), OK, COUNTS)), /no arrival result/, 'another time'); await assert.rejects(sign(id, signed(COUNTS, t, LATE, COUNTS)), /no arrival result/, 'another report');
  await sign(id, signed(COUNTS, t, OK, COUNTS));
});
test('a line that was refused on arrival is not received, and the bread beside it is', async () => {
  const id = await onTheWay(), t = at(300), s = signed(COUNTS, t, LATE, COUNTS); await addArrival(db, gb.scope, id, t, LATE);
  await assert.rejects(sign(id, s), /l2 was refused on arrival/); await assert.rejects(sign(id, signed(COUNTS, t, LATE, { l1: 20, l2: 1 })), /l2 was refused/); await sign(id, signed(COUNTS, t, LATE, { l1: 20, l2: 0 }));
});
test('no receipt is over what was picked up, empty, or about something else', async () => {
  const id = await onTheWay(), t = at(20); await addArrival(db, gb.scope, id, t, OK); const bad = (received: Record<string, number>, why: RegExp) => assert.rejects(sign(id, signed(COUNTS, t, OK, received)), why);
  await bad({ l1: 21, l2: 0 }, /more than was picked up/); await bad({ l1: -1, l2: 10 }, /more than was picked up/); await bad({ l9: 1 }, /more than was picked up/); await bad({ l1: 0, l2: 0 }, /names what was received/); await bad({}, /names what was received/);
  await assert.rejects(sign(id, signed({ l1: 90, l2: 10 }, t, OK, { l1: 90, l2: 0 })), /picked up does not change/); await assert.rejects(sign(id, { ...signed(COUNTS, t, OK, COUNTS), handover: { at: at(-60), counts: COUNTS } }), /picked up does not change/);
});
test('an arrival that is written down stays as it is', async () => {
  const id = await onTheWay(), t = at(20); await assert.rejects(sign(id, { ...signed(COUNTS, t, OK, {}), receipt: null }, 'PICKED_UP'), /no arrival result/);
  await addArrival(db, gb.scope, id, t, OK); await addArrival(db, gb.scope, id, at(5), OK); await sign(id, { ...signed(COUNTS, t, OK, {}), receipt: null }, 'PICKED_UP');
  await assert.rejects(sign(id, signed(COUNTS, at(5), OK, COUNTS)), /arrival does not change/); await assert.rejects(sign(id, pickedUp(COUNTS), 'PICKED_UP'), /arrival does not change/); await sign(id, signed(COUNTS, t, OK, COUNTS));
});
test('even the rules cannot let late food in: Postgres counts the real minutes itself', async () => {
  const id = await onTheWay(); await assert.rejects(addArrival(db, gb.scope, id, at(240), OK), /l2 was out for too long/); await addArrival(db, gb.scope, id, at(239), OK); await addArrival(db, gb.scope, id, at(240), LATE);
  await assert.rejects(addArrival(db, gb.scope, id, at(12 * 60 + 1), { l2: 'ALLOW' }), /too long|use by/);
  const dated = await onTheWay(gb, [{ ...LINE, printedDate: { kind: 'use_by', date: '2026-12-23' } }] as unknown as (typeof LINE)[]); await addArrival(db, gb.scope, dated, at(719), { l1: 'ALLOW' }); await assert.rejects(addArrival(db, gb.scope, dated, at(720), { l1: 'ALLOW' }), /use by date/);
  const cold = { ...COLD, minutesOut: 30 }, there = await onTheWay(us, [LINE, cold] as (typeof LINE)[]); await addArrival(db, us.scope, there, at(29), OK); await assert.rejects(addArrival(db, us.scope, there, at(30), OK), /l2 was out for too long/);
  const most = async (c: string, k: string, kept: string) => (await db.owner.query('SELECT most_minutes_out($1,$2,$3) AS n', [c, k, kept])).rows[0].n; assert.deepEqual([await most('US', 'eggs', 'chilled'), await most('US', 'prepared', 'hot'), await most('US', 'raw_animal', 'chilled'), await most('GB', 'prepared', 'hot'), await most('EG', 'prepared', 'chilled'), await most('US', 'dairy', 'hot')], [60, 60, 60, null, null, null], 'no invented limit');
});
test('an arrival lies between the pickup and now, and belongs to food that is on its way', async () => {
  const id = await onTheWay(); await assert.rejects(addArrival(db, gb.scope, id, at(-1), OK), /check constraint/); await assert.rejects(addArrival(db, gb.scope, id, new Date(Date.now() + 3_600_000).toISOString(), { l1: 'ALLOW' }), /later than now/);
  await assert.rejects(addArrival(db, gb.scope, id, at(20), OK, 'rules', at(1)), /pickup of this offer/); await assert.rejects(addArrival(db, gb.scope, await newOffer(db, gb.scope), at(20), OK), /pickup of this offer/);
});
test('only the rules write an arrival result, inside their own country, and nobody changes one', async () => {
  const id = await onTheWay(); for (const role of ['app', 'ai'] as const) await assert.rejects(addArrival(db, gb.scope, id, at(20), OK, role), /permission denied/);
  await assert.rejects(addArrival(db, us.scope, id, at(20), OK), /foreign key|pickup of this offer/); await assert.rejects(withScope(db.rules, us.scope, (c) => c.query('INSERT INTO arrival_results (offer_id, tenant_id, region_id, country_code, picked_up_at, arrived_at, report) VALUES ($1,$2,$3,$4,$5,$6,$7)', [id, gb.scope.tenantId, gb.scope.regionId, 'GB', PICKED, at(20), { lines: [] }])), /row-level security/);
  await addArrival(db, gb.scope, id, at(20), OK); await assert.rejects(db.owner.query('DELETE FROM arrival_results'), /append only/); await assert.rejects(run(gb.scope, 'UPDATE arrival_results SET report = NULL'), /permission denied/);
});
test('what hangs on an offer is seen by whoever sees the offer, and by nobody of another place, area or country', async () => {
  const id = await onTheWay(), s = gb.scope, by = (await import('node:crypto')).randomUUID; await addArrival(db, s, id, at(20), OK);
  await withScope(db.ai, s, (c) => c.query("INSERT INTO extractions (offer_id, tenant_id, region_id, country_code, mode, prompt_version, trace) VALUES ($1,$2,$3,$4,'mock','v','{}')", [id, s.tenantId, s.regionId, s.countryCode]));
  // Another source and another destination in the same area, each with its own person.
  const beside = async (kind: string, role: string) => { const place = by(), who = by(); await db.owner.query("INSERT INTO parties (id, tenant_id, region_id, country_code, org_path, kind, name, lat, lng, cell, closes_local) VALUES ($1,$2,$3,$4,$5,$6,'Beside',51.5,0,'d1','21:00')", [place, s.tenantId, s.regionId, s.countryCode, s.orgPath, kind]); await db.owner.query("INSERT INTO people (id, tenant_id, region_id, country_code, org_path, role, login, display_name, place_id) VALUES ($1,$2,$3,$4,$5,$6,$7,'Invented',$8)", [who, s.tenantId, s.regionId, s.countryCode, s.orgPath, role, who, place]); return as(s, who); };
  const donor2 = await beside('donor', 'donor'), charity2 = await beside('receiver', 'charity');
  const TABLES = ['offer_events', 'rule_results', 'approvals', 'extractions', 'arrival_results', 'audit_log'], n = async (who: DbScope, t: string) => (await run(who, `SELECT 1 FROM ${t} WHERE offer_id = $1`, [id])).rowCount!;
  for (const t of TABLES) {
    for (const p of [gb.donorPerson, gb.charityPerson, gb.dispatcher, gb.volunteer]) assert.ok(await n(as(s, p), t) > 0, `${t}: their own offer`);
    for (const [who, name] of [[donor2, 'another source'], [charity2, 'another destination'], [as(area2.scope, area2.dispatcher), 'another area'], [as(area2.scope, area2.donorPerson), 'a donor of another area'], [us.scope, 'another country'], [as(eg.scope, eg.charityPerson), 'another organisation'], [as(s, by()), 'nobody we know']] as const) assert.equal(await n(who, t), 0, `${t}: ${name}`);
  }
  // Before the approval the destination sees none of it either.
  const early = await newOffer(db, s); await addResult(db, s, early, 1, 'ALLOW', [LINE]); await setFacts(db, s, early, 'IN_REVIEW', 1, [LINE]); for (const t of ['offer_events', 'rule_results', 'audit_log']) { const c = (await run(as(s, gb.charityPerson), `SELECT 1 FROM ${t} WHERE offer_id = $1`, [early])).rowCount; assert.equal(c, 0, t); }
  const add = (who: DbScope) => run(who, "INSERT INTO offer_events (offer_id, seq, tenant_id, region_id, country_code, at, type, from_status, to_status, actor_kind, actor, attribution, detail) VALUES ($1,90,$2,$3,$4,now(),'note','PICKED_UP','PICKED_UP','human',$5,'HUMAN','{}')", [id, s.tenantId, s.regionId, s.countryCode, { kind: 'human', userId: who.userId }]);
  for (const who of [donor2, charity2]) await assert.rejects(add(who), /row-level security/); await add(as(s, gb.donorPerson));
});
test('entries of the trail that name no offer are for the people who run the area', async () => {
  const n = async (who: string) => (await run(as(gb.scope, who), 'SELECT 1 FROM audit_log WHERE offer_id IS NULL')).rowCount!; assert.ok(await n(gb.dispatcher) > 0, 'the rules in use'); assert.equal(await n(gb.donorPerson), 0); assert.equal(await n(gb.charityPerson), 0);
});
test('the trail keeps when the food arrived, who said so and what was refused', async () => {
  const kept = (await db.owner.query("SELECT audit_keep($1) AS k", [{ arrivedAt: at(20), how: 'stated', received: { l1: 2 }, refusedLines: ['l2'], note: 'a name' }])).rows[0].k; assert.deepEqual(Object.keys(kept).sort(), ['arrivedAt', 'how', 'received', 'refusedLines']);
});
