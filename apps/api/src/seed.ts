import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { PasswordHasher } from '@frd/platform';

/** Invented organisations. None of them exists, and none of the phone numbers is assigned to a real person here. */
const PLACES = {
  EG: { country: 'EG', region: 'Alexandria', zone: 'Africa/Cairo', locale: 'ar-EG', residency: 'me-central', path: 'eg.alexandria.sidi_gaber', donor: ['مطبخ السنابل', 31.2189, 29.9422], receiver: ['جمعية المائدة', 31.2256, 29.9561], closes: '21:00', currency: 'EGP' },
  GB: { country: 'GB', region: 'London', zone: 'Europe/London', locale: 'en-GB', residency: 'eu-central', path: 'gb.london.hackney', donor: ['Mare Lane Kitchen', 51.5423, -0.0554], receiver: ['Canalside Pantry', 51.5361, -0.0713], closes: '20:30', currency: 'GBP' },
  DE: { country: 'DE', region: 'Berlin', zone: 'Europe/Berlin', locale: 'en-GB', residency: 'eu-central', path: 'de.berlin.kreuzberg', donor: ['Lindenkrume Bakery', 52.4996, 13.4181], receiver: ['Tisch am Ufer', 52.5089, 13.4402], closes: '20:00', currency: 'EUR' },
  US: { country: 'US', region: 'Austin', zone: 'America/Chicago', locale: 'en-US', residency: 'us-east', path: 'us.austin.east', donor: ['Juniper Street Kitchen', 30.2621, -97.7201], receiver: ['Eastside Table', 30.2702, -97.7034], closes: '20:00', currency: 'USD' },
} as const;
export interface DemoPlace { tenantId: string; regionId: string; countryCode: string }
export type DemoIds = Record<'EG' | 'GB' | 'DE' | 'US' | 'EG2', DemoPlace>;

export async function seedDemo(owner: Pool, password: string): Promise<DemoIds> {
  const hash = await new PasswordHasher().hash(password), out: Partial<DemoIds> = {};
  const add = async (key: keyof DemoIds, p: (typeof PLACES)[keyof typeof PLACES], ids: DemoPlace, path: string) => {
    const v = [ids.tenantId, ids.regionId, p.country];
    await owner.query('INSERT INTO org_nodes VALUES ($1,$2,$3,$4,$5,$6)', [...v, path, path, path.endsWith('smouha') ? 'smouha' : p.region.toLowerCase()]);
    for (const [login, role] of [['donor', 'donor'], ['dispatcher', 'dispatcher'], ['dispatcher2', 'dispatcher'], ['volunteer', 'volunteer'], ['volunteer2', 'volunteer'], ['charity', 'charity'], ['admin', 'admin']] as const) await owner.query('INSERT INTO people (id, tenant_id, region_id, country_code, org_path, role, login, display_name, password_hash) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)', [randomUUID(), ...v, role === 'admin' && key !== 'EG2' ? path.split('.').slice(0, 2).join('.') : path, role, `${login}-${key.toLowerCase()}`, `Demo ${login.replace('2', ' 2')}`, hash]);
    for (const [kind, [name, lat, lng], nonprofit, closes] of [['donor', p.donor, null, null], ['receiver', p.receiver, true, p.closes]] as const) await owner.query('INSERT INTO parties (id, tenant_id, region_id, country_code, org_path, kind, name, lat, lng, cell, nonprofit, closes_local, currency) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)', [randomUUID(), ...v, path, kind, name, lat, lng, path, nonprofit, closes, p.currency]);
    out[key] = ids;
  };
  for (const [key, p] of Object.entries(PLACES) as [Exclude<keyof DemoIds, 'EG2'>, (typeof PLACES)[keyof typeof PLACES]][]) {
    const ids = { tenantId: randomUUID(), regionId: randomUUID(), countryCode: p.country };
    await owner.query('INSERT INTO tenants VALUES ($1,$2)', [ids.tenantId, `Demo ${p.region}`]);
    await owner.query('INSERT INTO regions VALUES ($1,$2,$3,$4,$5,$6,$7)', [ids.regionId, ids.tenantId, p.country, p.region, p.zone, p.locale, p.residency]);
    await add(key, p, ids, p.path);
    if (key === 'EG') await add('EG2', p, ids, 'eg.alexandria.smouha'); // a second branch of the same region
  }
  return out as DemoIds;
}
