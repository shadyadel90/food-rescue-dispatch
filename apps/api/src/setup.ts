import pg from 'pg';
import { jsonLog } from '@frd/platform';
import { migrate, poolFor, setLoginPasswords } from '@frd/db';
import { checkLogins, firstOrganisation, makePractice } from './first.ts';
import { sampleOffers } from './sample.ts';
import { seedDemo } from './seed.ts';

/** Runs once before the API starts, as the owner of the database. The API itself never gets this login. */
const env = (k: string): string => { const v = process.env[k]; if (!v) throw new Error(`Set ${k}`); return v; };
const log = jsonLog(), url = env('FRD_ADMIN_DATABASE_URL');
const done = await migrate(url);
const owner = new pg.Pool({ connectionString: url, max: 2 });
await checkLogins(owner);
await setLoginPasswords(owner, env('FRD_LOGIN_PASSWORD'));
// Used only while there is no organisation, so that they can stay set when the container starts again. Then they do nothing.
const set = (k: string) => process.env[`FRD_FIRST_${k}`] ?? '', wanted = ['ORG', 'AREA', 'COUNTRY', 'ADMIN_LOGIN', 'ADMIN_PASSWORD'].some(set);
const first = wanted ? await firstOrganisation(owner, { org: set('ORG'), area: set('AREA'), country: set('COUNTRY'), login: set('ADMIN_LOGIN'), password: set('ADMIN_PASSWORD'), timeZone: set('TIME_ZONE') }) : null;
const demo = process.env['FRD_DEMO_PASSWORD'];
const empty = (await owner.query('SELECT 1 FROM tenants LIMIT 1')).rowCount === 0; // asked before practice is made
if (demo && empty) {
  const ids = await seedDemo(owner, demo), login = new URL(url); login.password = env('FRD_LOGIN_PASSWORD');
  const at = login.toString(), pools = { app: poolFor(at, 'frd_app'), rules: poolFor(at, 'frd_rules'), ai: poolFor(at, 'frd_ai'), timer: poolFor(at, 'frd_timer') };
  // The handover codes of the sample runs are made with the same secret that the API will use.
  await sampleOffers({ owner, pools, demo: ids, secret: env('FRD_SECRET'), now: Date.now() });
  await Promise.all(Object.values(pools).map((p) => p.end()));
}
const practice = process.env['FRD_PRACTICE'] ? await makePractice(owner, process.env['FRD_PRACTICE']) : null;
await owner.end();
const said = (made: boolean) => (made ? 'made' : 'already there, nothing changed');
log('database ready', { migrations: done.length, demo_people: Boolean(demo && empty), ...(first === null ? {} : { first_organisation: said(first) }), ...(practice === null ? {} : { practice: said(practice) }) });
