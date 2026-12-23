import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { migrate, poolFor } from '@frd/db';
import { sampleOffers, seedDemo } from '../apps/api/src/index.ts';

/** npm run seed:demo makes a throwaway database, fills it, and prints what is in it.
 *  Set FRD_ADMIN_DATABASE_URL to fill an empty database that you want to keep. */
const url = process.env['FRD_ADMIN_DATABASE_URL']!, kept = !process.env['FRD_THROWAWAY'];
const password = process.env['FRD_DEMO_PASSWORD'] || randomBytes(6).toString('hex'), secret = process.env['FRD_SECRET'] || randomBytes(32).toString('hex');
await migrate(url);
const owner = new pg.Pool({ connectionString: url, max: 2 });
if ((await owner.query('SELECT 1 FROM tenants LIMIT 1')).rowCount) { console.error('This database already has data. Sample data goes only into an empty one.'); await owner.end(); process.exit(1); }
const pools = { app: poolFor(url, 'frd_app'), rules: poolFor(url, 'frd_rules'), ai: poolFor(url, 'frd_ai'), timer: poolFor(url, 'frd_timer') };
const made = await sampleOffers({ owner, pools, demo: await seedDemo(owner, password), secret, now: Date.now() });
console.table(made);
const total = async (t: string) => (await owner.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${t}`)).rows[0]!.n;
console.log(`${await total('offers')} offers, ${await total('offer_events')} events, ${await total('audit_log')} audit entries, all invented.`);
console.log(kept ? `Password for every demo login: ${password}` : 'This database is deleted now. npm run app starts one with the same data and keeps it open for you.');
await Promise.all([owner, ...Object.values(pools)].map((p) => p.end()));
