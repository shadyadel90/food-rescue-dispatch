import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { LOGINS } from '@frd/db';
import { COUNTRY_PROFILES } from '@frd/domain';
import { PasswordHasher } from '@frd/platform';
import { LOGIN } from './validate.ts';

export interface First { org: string; area: string; country: string; login: string; password: string; timeZone?: string | undefined }
const ZONES: Record<string, string> = { EG: 'Africa/Cairo', GB: 'Europe/London', DE: 'Europe/Berlin' }, PRACTICE = 'practice';
const isZone = (z: string): boolean => { try { new Intl.DateTimeFormat('en', { timeZone: z }); return true; } catch { return false; } };

/** All or nothing, and two set-ups at once take turns. */
async function once<T>(owner: Pool, fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await owner.connect();
  try { await c.query("BEGIN; SELECT pg_advisory_xact_lock(hashtextextended('first set-up', 0))"); const out = await fn(c); await c.query('COMMIT'); return out; }
  catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; } finally { c.release(); }
}
async function area(c: PoolClient, a: { org: string; region: string; country: string; zone: string; code: string; practice: boolean }) {
  const t = randomUUID(), r = randomUUID(), p = COUNTRY_PROFILES[a.country]!, path = `${a.country.toLowerCase()}.${a.code.replaceAll('-', '_')}`;
  await c.query('INSERT INTO tenants VALUES ($1,$2)', [t, a.org]);
  await c.query('INSERT INTO regions VALUES ($1,$2,$3,$4,$5,$6,$7)', [r, t, a.country, a.region, a.zone, p.defaultLocale, p.residency]);
  await c.query('INSERT INTO org_nodes (tenant_id, region_id, country_code, path, name, code, practice, open_to_join) VALUES ($1,$2,$3,$4,$5,$6,$7,$7)', [t, r, a.country, path, a.region, a.code, a.practice]);
  return { scope: [t, r, a.country, path], currency: p.currency, path };
}

/** The first organisation, its area and its admin, with the overview. False when there is one already, and then nothing is changed. The password is never printed, and the admin has to choose another at the first sign-in. */
export async function firstOrganisation(owner: Pool, f: First): Promise<boolean> {
  const code = f.area.trim().toLowerCase(), zone = f.timeZone || ZONES[f.country];
  const wrong = !f.org.trim() ? 'FRD_FIRST_ORG' : !/^[a-z0-9-]{2,40}$/.test(code) || code === PRACTICE ? 'FRD_FIRST_AREA' : !COUNTRY_PROFILES[f.country] ? 'FRD_FIRST_COUNTRY' : !LOGIN.test(f.login) ? 'FRD_FIRST_ADMIN_LOGIN' : f.password.length < 12 ? 'FRD_FIRST_ADMIN_PASSWORD' : !zone || !isZone(zone) ? 'FRD_FIRST_TIME_ZONE' : null;
  return once(owner, async (c) => {
    if ((await c.query('SELECT 1 FROM tenants t WHERE NOT EXISTS (SELECT 1 FROM org_nodes n WHERE n.tenant_id = t.id AND n.practice) LIMIT 1')).rowCount) return false;
    if (wrong) throw new Error(`${wrong} is missing or not in the right form`); // the name of the setting only, never what stands in it
    const a = await area(c, { org: f.org.trim(), region: code, country: f.country, zone: zone!, code, practice: false }), id = randomUUID();
    await c.query("INSERT INTO people (id, tenant_id, region_id, country_code, org_path, role, login, display_name, password_hash, must_change) VALUES ($1,$2,$3,$4,$5,'admin',$6,$6,$7,true)", [id, ...a.scope, f.login.toLowerCase(), await new PasswordHasher().hash(f.password)]);
    await c.query('INSERT INTO overseers (person_id) VALUES ($1)', [id]);
    return true;
  });
}

const SPOTS: Record<string, readonly [number, number, number, number]> = { EG: [31.2189, 29.9422, 31.2256, 29.9561], GB: [51.5423, -0.0554, 51.5361, -0.0713], DE: [52.4996, 13.4181, 52.5089, 13.4402], US: [30.2621, -97.7201, 30.2702, -97.7034] };
const NAMES = { en: { donor: 'Practice bakery', charity: 'Practice charity', dispatcher: 'Practice dispatcher', volunteer: 'Practice volunteer', admin: 'Practice admin' }, ar: { donor: 'فرن التدريب', charity: 'جمعية التدريب', dispatcher: 'منسّق التدريب', volunteer: 'متطوع التدريب', admin: 'مشرف التدريب' } };
/** One practice area, in an organisation of its own, open to whoever wants to try. Its people are made up and cannot sign in. False when there is one already. */
export async function makePractice(owner: Pool, country: string): Promise<boolean> {
  const spot = SPOTS[country]; if (!spot) throw new Error('FRD_PRACTICE is the code of a country that has rules, such as GB');
  return once(owner, async (c) => {
    if ((await c.query('SELECT 1 FROM org_nodes WHERE practice LIMIT 1')).rowCount) return false;
    const a = await area(c, { org: 'Practice', region: 'Practice', country, zone: ZONES[country] ?? 'America/Chicago', code: PRACTICE, practice: true }), names = NAMES[COUNTRY_PROFILES[country]!.dir === 'rtl' ? 'ar' : 'en'];
    const place = async (kind: 'donor' | 'receiver', name: string, lat: number, lng: number) => { const id = randomUUID(); await c.query('INSERT INTO parties (id, tenant_id, region_id, country_code, org_path, kind, name, lat, lng, cell, nonprofit, closes_local, currency, place_type) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$5::ltree::text,$10,$11,$12,$13)', [id, ...a.scope, kind, name, lat, lng, kind === 'receiver' ? true : null, kind === 'receiver' ? '23:59' : null, a.currency, kind === 'receiver' ? 'charity' : 'bakery']); return id; };
    const at = { donor: await place('donor', names.donor, spot[0], spot[1]), charity: await place('receiver', names.charity, spot[2], spot[3]) } as Record<string, string>;
    for (const role of ['donor', 'dispatcher', 'volunteer', 'charity', 'admin'] as const) await c.query('INSERT INTO people (id, tenant_id, region_id, country_code, org_path, role, display_name, made_up, place_id) VALUES ($1,$2,$3,$4,$5,$6,$7,true,$8)', [randomUUID(), ...a.scope, role, names[role], at[role] ?? null]);
    return true;
  });
}

/** The locks run as the owner and have to see every row. The logins of the services must not. A database where either is wrong looks fine and is not, so the set-up stops. */
export async function checkLogins(owner: Pool): Promise<void> {
  const loose = (await owner.query<{ rolname: string }>('SELECT rolname FROM pg_roles WHERE rolname = ANY($1) AND (rolsuper OR rolbypassrls OR rolcreaterole)', [[...LOGINS]])).rows.map((r) => r.rolname);
  if (loose.length > 0) throw new Error(`These logins can pass row security and must not: ${loose.join(', ')}`);
  const { free, held, inside } = (await owner.query<{ free: boolean; held: boolean; inside: boolean }>(`SELECT rolsuper OR rolbypassrls AS free, EXISTS (SELECT 1 FROM unnest($1::text[]) l WHERE pg_has_role(current_user, l, 'USAGE')) AS inside,
    NOT EXISTS (SELECT 1 FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relforcerowsecurity AND c.relname IN ('people', 'offers', 'audit_log') AND NOT EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid = c.oid AND p.polname = 'owner_reads' AND r.oid = ANY (p.polroles))) AS held FROM pg_roles r WHERE rolname = current_user`, [[...LOGINS]])).rows[0]!;
  if (!free && (!held || inside)) throw new Error('The owner of the database cannot see its own rows. Run the set-up with the login that ran it the first time, and do not make it a member of a login of the services');
}
