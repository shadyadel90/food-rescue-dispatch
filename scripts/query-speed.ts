import { writeFileSync } from 'node:fs';
import { Gateway, MemoryQuotaStore, MockProvider } from '@frd/ai';
import type { Role } from '@frd/domain';
import { HandoverCodes } from '@frd/platform';
import { AdminService } from '../apps/api/src/admin.ts';
import { sampleOffers, seedDemo } from '../apps/api/src/index.ts';
import { OverviewService } from '../apps/api/src/overview.ts';
import { OfferService, type Person } from '../apps/api/src/service.ts';
import { freshDb } from '../packages/db/test/helpers.ts';
import { bulkOffers, inside, watch, type Seen } from './bulk-offers.ts';

/** npm run query:speed [copies] [file.json]   Fills a throwaway database, runs what the API runs, and prints what Postgres did. */
const copies = Number(process.argv[2] ?? 100_000), file = process.argv[3], db = await freshDb(), demo = await seedDemo(db.owner, 'x'), secret = 's'.repeat(40), now = () => Date.now();
await sampleOffers({ owner: db.owner, pools: db, demo, secret, now: now() });
const size = await bulkOffers(db.owner, copies); console.log(`${size.offers} offers, ${size.audit} audit entries`);
const seen: Seen[] = [], pools = { app: watch(db.app, seen), rules: db.rules, ai: db.ai, timer: watch(db.timer, seen) };
const service = new OfferService({ pools, codes: new HandoverCodes(secret), now, gateway: new Gateway({ providers: [new MockProvider()], cache: null, clock: now, quota: new MemoryQuotaStore({ maxCallsPerDay: 0, maxMicroUsdPerDay: 0 }) }), quotaFor: () => new MemoryQuotaStore({ maxCallsPerDay: 0, maxMicroUsdPerDay: 0 }) });
const people = (await db.owner.query<{ id: string; role: Role; org_path: string; login: string }>("SELECT id, role, org_path::text, login FROM people WHERE login LIKE '%-gb'")).rows;
const as = (role: Role): Person => { const p = people.find((x) => x.role === role)!; return { role, scope: { ...demo.GB, orgPath: p.org_path, userId: p.id } }; };
const one = (await db.owner.query<{ id: string }>("SELECT id FROM offers WHERE org_path = 'gb.london.hackney' AND status = 'RECEIVED' LIMIT 1")).rows[0]?.id ?? (await db.owner.query<{ id: string }>("SELECT id FROM offers WHERE country_code = 'GB' AND status = 'RECEIVED' LIMIT 1")).rows[0]!.id;
/** The overview of the organisation that works in two countries. */
const wide = await (async (): Promise<Person> => { const p = (await db.owner.query<{ id: string; org_path: string }>("SELECT id, org_path::text FROM people WHERE login = 'admin-eg'")).rows[0]!; return { role: 'admin', scope: { ...demo.EG, orgPath: p.org_path, userId: p.id } }; })();
const admin = new AdminService(pools.app, null as never, now), overview = new OverviewService(pools.app, now), page = (await service.list(as('dispatcher'), false, null)).next;
const work: [string, () => Promise<unknown>][] = [
  ...(['donor', 'dispatcher', 'charity', 'volunteer', 'admin'] as const).map((r): [string, () => Promise<unknown>] => [`Open offers, ${r}`, () => service.list(as(r), true, null)]),
  ['Closed offers, dispatcher', () => service.list(as('dispatcher'), false, null)], ['Closed offers, second page', () => service.list(as('dispatcher'), false, page)], ['Closed offers, volunteer', () => service.list(as('volunteer'), false, null)], ['Closed offers, charity', () => service.list(as('charity'), false, null)],
  ['Totals, 14 days', () => service.totals(as('dispatcher'), 14)], ['Totals, 90 days, whole area', () => service.totals(as('admin'), 90)], ['Spreadsheet, 14 days', () => service.export(as('dispatcher'), 14)],
  ['One offer', () => service.get(as('dispatcher'), one)], ['Audit trail of one offer', () => service.audit(as('dispatcher'), one)], ['Changes by admins', () => admin.log(as('admin'))], ['Timer, nothing due', () => service.sweep()],
  ['Right now, one area', () => overview.operations(as('dispatcher'))], ['Right now, all areas of an admin', () => overview.operations(as('admin'))],
  ...[14, 90].map((days): [string, () => Promise<unknown>] => [`Overview, ${days} days, two countries`, () => overview.counts(wide, days)]),
];
const rows = [], day = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
/** The rows and indexes behind the function. The time and the blocks are those of the call that the API makes. */
const look = (days: number) => inside(db.owner, wide.scope.userId, [demo.EG.tenantId, demo.EG.regionId, 'EG'], 'SELECT * FROM overview_counts($1, $2, $3)', [day(days - 1), day(-1), new Date()]);
for (const [name, run] of work) {
  const runs: Seen[] = [];
  for (let i = 0; i < 6; i++) { seen.length = 0; await run(); if (i > 0) runs.push({ ...seen[0]!, ms: seen.reduce((n, x) => n + x.ms, 0), blocks: seen.reduce((n, x) => n + x.blocks, 0), read: seen.reduce((n, x) => n + x.read, 0), scans: seen.flatMap((x) => x.scans) }); } // the first run only warms the cache
  const mid = runs.sort((a, b) => a.ms - b.ms)[2]!;
  if (mid.sql.includes('overview_counts')) Object.assign(mid, await look(Number(/\d+/.exec(name)![0]))); rows.push({ query: name, ms: Number(mid.ms.toFixed(1)), blocks: mid.blocks, rows: mid.read, scan: mid.scans.join(' + ') });
}
console.table(rows); if (file) writeFileSync(file, JSON.stringify({ at: new Date().toISOString().slice(0, 10), ...size, rows }, null, 2));
await db.close();
