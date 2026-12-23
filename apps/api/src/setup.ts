import pg from 'pg';
import { jsonLog } from '@frd/platform';
import { migrate, setLoginPasswords } from '@frd/db';
import { seedDemo } from './seed.ts';

/** Runs once before the API starts, as the owner of the database. The API itself never gets this login. */
const env = (k: string): string => { const v = process.env[k]; if (!v) throw new Error(`Set ${k}`); return v; };
const log = jsonLog(), url = env('FRD_ADMIN_DATABASE_URL');
const done = await migrate(url);
const owner = new pg.Pool({ connectionString: url, max: 2 });
await setLoginPasswords(owner, env('FRD_LOGIN_PASSWORD'));
const demo = process.env['FRD_DEMO_PASSWORD'];
const empty = (await owner.query('SELECT 1 FROM tenants LIMIT 1')).rowCount === 0;
if (demo && empty) await seedDemo(owner, demo);
await owner.end();
log('database ready', { migrations: done.length, demo_people: Boolean(demo && empty) });
