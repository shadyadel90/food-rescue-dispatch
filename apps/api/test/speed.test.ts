import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Gateway, MemoryQuotaStore, MockProvider } from '@frd/ai';
import { CLOSED, type Role } from '@frd/domain';
import { HandoverCodes } from '@frd/platform';
import { freshDb, type Db } from '../../../packages/db/test/helpers.ts';
import { bulkOffers, inside, watch, type Seen } from '../../../scripts/bulk-offers.ts';
import { sampleOffers, seedDemo, type DemoIds } from '../src/index.ts';
import { OverviewService } from '../src/overview.ts';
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
  const e = await look(() => service.export(who, 14));
  // Postgres walks the index, or first notes in it which pages hold those days. How the teams happen to lie on the disk decides which one is cheaper, and both read only those days.
  assert.match(e.at.scans.join(' + '), /^(Index Scan offers_newest|Bitmap Heap Scan offers \+ Bitmap Index Scan offers_newest)$/); assert.ok(e.at.read <= 600, `${e.at.read} rows read`); assert.equal(e.out.offers.length, t.out.reduce((n, x) => n + x.n, 0));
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
test('the overview reads the days it is asked for through the index, and opens only the offers that are open', async () => {
  const who = await as('admin'); await db.owner.query('INSERT INTO overseers (person_id) VALUES ($1)', [who.scope.userId]); const day = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
  const ask = (days: number) => inside(db.owner, who.scope.userId, [who.scope.tenantId, who.scope.regionId, 'GB'], 'SELECT * FROM overview_counts($1, $2, $3)', [day(days - 1), day(-1), new Date()]), n = async (more: string) => Number((await db.owner.query<{ n: string }>(`SELECT count(*) AS n FROM offers WHERE tenant_id = $1 ${more}`, [who.scope.tenantId])).rows[0]!.n);
  for (const days of [14, 90]) {
    const at = await ask(days), made = await n(`AND created_at >= now() - interval '${days} days'`); assert.ok(at.scans.includes('Index Only Scan offers_newest'), at.scans.join(', ')); assert.ok(!at.scans.some((x) => /^(Seq|Bitmap Heap) Scan offers/.test(x)), at.scans.join(', '));
    assert.ok(at.read <= 2 * made + await n("AND status NOT IN ('BLOCKED', 'DECLINED', 'RECEIVED', 'REJECTED', 'EXPIRED', 'CANCELLED')") + 200, `${at.read} rows read for ${made} offers`);
  }
  const body = (await db.owner.query<{ x: string }>("SELECT prosrc AS x FROM pg_proc WHERE proname = 'overview_counts'")).rows[0]!.x; assert.deepEqual([...body.match(/NOT IN \(('[A-Z_', ]+)\)/)![1]!.matchAll(/'([A-Z_]+)'/g)].map((m) => m[1]), [...CLOSED], 'the same closed states as the workflow');
});
test('the page of one area walks the open offers, and looks at a week for what was received', async () => {
  const who = await as('dispatcher'); seen.length = 0; const x = await new OverviewService(watch(db.app, seen), () => Date.now()).operations(who); assert.ok(x.open.length > 0); assert.equal(seen.length, 2);
  assert.ok(seen[0]!.scans.includes('Index Scan offers_open'), seen[0]!.scans.join(', ')); assert.ok(seen[1]!.scans.includes('Index Scan offers_newest'), seen[1]!.scans.join(', ')); const n = Number((await db.owner.query<{ n: string }>("SELECT count(*) AS n FROM offers WHERE country_code = 'GB' AND created_at >= now() - interval '9 days'")).rows[0]!.n); assert.ok(seen[1]!.read <= n + 100, `${seen[1]!.read} rows read, ${n} offers in those days`);
});
