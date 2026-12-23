import pg from 'pg';
import { jsonLog } from '@frd/platform';
import { migrate, poolFor, setLoginPasswords } from '@frd/db';
import { sampleOffers } from './sample.ts';
import { seedDemo } from './seed.ts';

/** Runs once before the API starts, as the owner of the database. The API itself never gets this login. */
const env = (k: string): string => { const v = process.env[k]; if (!v) throw new Error(`Set ${k}`); return v; };
const log = jsonLog(), url = env('FRD_ADMIN_DATABASE_URL');
const done = await migrate(url);
const owner = new pg.Pool({ connectionString: url, max: 2 });
await setLoginPasswords(owner, env('FRD_LOGIN_PASSWORD'));
const demo = process.env['FRD_DEMO_PASSWORD'];
const empty = (await owner.query('SELECT 1 FROM tenants LIMIT 1')).rowCount === 0;
if (demo && empty) {
  const ids = await seedDemo(owner, demo), login = new URL(url); login.password = env('FRD_LOGIN_PASSWORD');
  const at = login.toString(), pools = { app: poolFor(at, 'frd_app'), rules: poolFor(at, 'frd_rules'), ai: poolFor(at, 'frd_ai'), timer: poolFor(at, 'frd_timer') };
  // The handover codes of the sample runs are made with the same secret that the API will use.
  await sampleOffers({ owner, pools, demo: ids, secret: env('FRD_SECRET'), now: Date.now() });
  await Promise.all(Object.values(pools).map((p) => p.end()));
}
await owner.end();
log('database ready', { migrations: done.length, demo_people: Boolean(demo && empty) });
