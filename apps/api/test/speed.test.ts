import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Gateway, MemoryQuotaStore, MockProvider } from '@frd/ai';
import { CLOSED, type Role } from '@frd/domain';
import { HandoverCodes } from '@frd/platform';
import { freshDb, type Db } from '../../../packages/db/test/helpers.ts';
import { bulkOffers, watch, type Seen } from '../../../scripts/bulk-offers.ts';
import { sampleOffers, seedDemo, type DemoIds } from '../src/index.ts';
import { OfferService, type Person } from '../src/service.ts';

/** Times change from machine to machine, so these tests look at how many rows Postgres reads, and through which index. */
let db: Db, demo: DemoIds, service: OfferService; const seen: Seen[] = [], RARE = randomUUID();
before(async () => {
  db = await freshDb(); demo = await seedDemo(db.owner, 'x'); await sampleOffers({ owner: db.owner, pools: db, demo, secret: 's'.repeat(40), now: Date.now(), days: 3 });
  await bulkOffers(db.owner, 20_000);
  const c = await db.owner.connect(); await c.query("SET session_replication_role = 'replica'");
  await c.query("UPDATE offers SET state = jsonb_set(state, '{claim}', jsonb_build_object('volunteerId', $1::text)) WHERE id IN (SELECT id FROM offers WHERE org_path = 'gb.london.b3' AND status = 'RECEIVED' LIMIT 3)", [RARE]); await c.query("SET session_replication_role = 'origin'"); await c.query('ANALYZE offers'); c.release();
  await db.owner.query("INSERT INTO people (id, tenant_id, region_id, country_code, org_path, role, login, display_name) SELECT $1, tenant_id, region_id, country_code, org_path, 'volunteer', 'rare-gb', 'Demo' FROM people WHERE login = 'volunteer-gb'", [RARE]);
  const none = () => new MemoryQuotaStore({ maxCallsPerDay: 0, maxMicroUsdPerDay: 0 });
  service = new OfferService({ pools: { app: watch(db.app, seen), rules: db.rules, ai: db.ai, timer: watch(db.timer, seen) }, codes: new HandoverCodes('s'.repeat(40)), now: () => Date.now(), gateway: new Gateway({ providers: [new MockProvider()], cache: null, clock: () => Date.now(), quota: none() }), quotaFor: none });
});
after(() => db.close());
const as = async (role: Role): Promise<Person> => { const p = (await db.owner.query<{ id: string; org_path: string }>('SELECT id, org_path::text FROM people WHERE login = $1', [`${role}-gb`])).rows[0]!; return { role, scope: { ...demo.GB, orgPath: p.org_path, userId: p.id } }; };
const look = async <T>(run: () => Promise<T>): Promise<{ out: T; at: Seen }> => { seen.length = 0; const out = await run(); assert.equal(seen.length, 1); return { out, at: seen[0]! }; };
const good = (at: Seen, index: string, most: number) => { assert.equal(at.scans.length, 1); assert.match(at.scans[0]!, new RegExp(`^Index (Only )?Scan ${index}$`)); assert.ok(at.read <= most, `${at.read} rows read, and ${most} is the most it should need`); };

test('the open list reads only open offers, for every role', async () => {
  // How many samples are open depends on the hour and on chance, so the most it may read is counted and not written down. All of it is under 1% of the offers.
  const n = Number((await db.owner.query<{ n: string }>('SELECT count(*) AS n FROM offers WHERE status <> ALL ($1)', [CLOSED])).rows[0]!.n); assert.ok(n < 200, `${n} offers are open`);
  for (const role of ['donor', 'dispatcher', 'charity', 'volunteer', 'admin'] as const) { const who = await as(role), { at } = await look(() => service.list(who, true, null)); good(at, 'offers_open', n); }
});
test('the closed list walks the newest and stops at the page, also for the pages after it', async () => {
  const who = await as('dispatcher'), first = await look(() => service.list(who, false, null)); assert.equal(first.out.offers.length, 50); good(first.at, 'offers_newest', 1200);
  const second = await look(() => service.list(who, false, first.out.next)); good(second.at, 'offers_newest', 1200); assert.ok(!second.out.offers.some((o) => first.out.offers.some((x) => x.id === o.id)));
});
test('a volunteer with few runs does not read everyone else’s', async () => {
  const v = await as('admin'), who: Person = { role: 'volunteer', scope: { ...v.scope, userId: RARE } }, { out, at } = await look(() => service.list(who, false, null)); assert.equal(out.offers.length, 3); good(at, 'offers_volunteer', 3);
});
test('totals never open an offer, and the spreadsheet reads only its days', async () => {
  const who = await as('dispatcher'), t = await look(() => service.totals(who, 14)); good(t.at, 'offers_newest', 600); assert.match(t.at.scans[0]!, /Only/);
  const e = await look(() => service.export(who, 14)); good(e.at, 'offers_newest', 600); assert.equal(e.out.offers.length, t.out.reduce((n, x) => n + x.n, 0));
});
test('one offer, its trail and the timer read what they return', async () => {
  const who = await as('dispatcher'), id = (await service.list(who, false, null)).offers[0]!.id; good((await look(() => service.get(who, id))).at, 'offers_pkey', 1);
  seen.length = 0; const trail = (await service.audit(who, id))!; assert.ok(trail.length > 0); assert.ok(seen.at(-1)!.scans.some((x) => x.endsWith('audit_log_offer')) && seen.at(-1)!.scans.some((x) => x.endsWith('offers_pkey')) && seen.at(-1)!.read <= 2 * trail.length, 'each entry, and for each a look by its key at the offer that decides who may see it');
  seen.length = 0; await service.sweep(); assert.ok(seen[0]!.read <= 100); assert.ok(seen[0]!.scans.some((x) => x.endsWith('offers_due')));
});
test('the index of open offers names the same states as the workflow', async () => {
  const where = (await db.owner.query<{ x: string }>("SELECT pg_get_expr(indpred, indrelid) AS x FROM pg_index WHERE indexrelid = 'offers_open'::regclass")).rows[0]!.x;
  assert.deepEqual([...where.matchAll(/'([A-Z_]+)'/g)].map((m) => m[1]), [...CLOSED]);
});
