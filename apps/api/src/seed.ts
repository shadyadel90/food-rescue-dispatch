import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { PasswordHasher } from '@frd/platform';

/** Invented organisations. None of them exists, and none of the phone numbers is assigned to a real person here. */
const PLACES = {
  EG: { country: 'EG', region: 'Alexandria', zone: 'Africa/Cairo', locale: 'ar-EG', residency: 'me-central', path: 'eg.alexandria.sidi_gaber', donor: ['فرن السنابل', 31.2189, 29.9422], receiver: ['جمعية المائدة', 31.2256, 29.9561], closes: '21:00', currency: 'EGP' },
  GB: { country: 'GB', region: 'London', zone: 'Europe/London', locale: 'en-GB', residency: 'eu-central', path: 'gb.london.hackney', donor: ['Mare Lane Bakehouse', 51.5423, -0.0554], receiver: ['Canalside Pantry', 51.5361, -0.0713], closes: '20:30', currency: 'GBP' },
  DE: { country: 'DE', region: 'Berlin', zone: 'Europe/Berlin', locale: 'en-GB', residency: 'eu-central', path: 'de.berlin.kreuzberg', donor: ['Lindenkrume Bakery', 52.4996, 13.4181], receiver: ['Tisch am Ufer', 52.5089, 13.4402], closes: '20:00', currency: 'EUR' },
  US: { country: 'US', region: 'Austin', zone: 'America/Chicago', locale: 'en-US', residency: 'us-east', path: 'us.austin.east', donor: ['Juniper Street Bagels', 30.2621, -97.7201], receiver: ['Eastside Table', 30.2702, -97.7034], closes: '20:00', currency: 'USD' },
} as const;
/** The Egyptian area has several of each, so that a "no" has somewhere to go. Each place has a person who signs in with the short name and -eg. */
const MORE = {
  sources: [['restaurant', 'restaurant', 'مطعم النوّة', 31.2318, 29.9524], ['hotel', 'hotel', 'فندق باب البحر', 31.2101, 29.9187], ['caterer', 'caterer', 'ولائم الفنار', 31.206, 29.953]],
  destinations: [
    ['kitchen', 'community_kitchen', 'مطبخ اللمّة', 31.208, 29.925, true, ['dry_bakery', 'produce', 'dairy_eggs', 'meat_fish', 'packaged', 'frozen'], '08:00', '20:00'],
    ['fridge', 'public_fridge', 'ثلاجة شارع النخيل', 31.233, 29.948, null, ['dry_bakery', 'produce', 'packaged', 'drinks'], null, '23:59'],
    ['distributor', 'distributor', 'قافلة السكّة', 31.205, 29.96, null, ['prepared', 'dry_bakery', 'packaged', 'drinks'], '10:00', '23:00'],
  ],
} as const;
export interface DemoPlace { tenantId: string; regionId: string; countryCode: string }
export type DemoIds = Record<'EG' | 'GB' | 'DE' | 'US' | 'EG2' | 'GB2', DemoPlace>;
/** The Egyptian organisation also works in a second country, so that the overview has something to add up. */
const LEEDS = { ...PLACES.GB, region: 'Leeds', path: 'gb.leeds.headrow', donor: ['Copper Kettle Bakery', 53.7997, -1.5441], receiver: ['Riverbank Table', 53.7925, -1.5327] } as const;

export async function seedDemo(owner: Pool, password: string): Promise<DemoIds> {
  const hash = await new PasswordHasher().hash(password), out: Partial<DemoIds> = {};
  const add = async (key: keyof DemoIds, p: (typeof PLACES)[keyof typeof PLACES] | typeof LEEDS, ids: DemoPlace, path: string) => {
    const v = [ids.tenantId, ids.regionId, p.country];
    await owner.query('INSERT INTO org_nodes VALUES ($1,$2,$3,$4,$5,$6)', [...v, path, path, path.endsWith('smouha') ? 'smouha' : p.region.toLowerCase()]);
    await owner.query('UPDATE org_nodes SET open_to_join = true WHERE path = $1 AND tenant_id = $2', [path, ids.tenantId]); // so that somebody can try the form
    const party = async (kind: 'donor' | 'receiver', type: string, name: string, lat: number, lng: number, nonprofit: boolean | null, closes: string | null, accepts: readonly string[] = [], opens: string | null = null) => {
      const id = randomUUID(); await owner.query('INSERT INTO parties (id, tenant_id, region_id, country_code, org_path, kind, name, lat, lng, cell, nonprofit, closes_local, currency, place_type, accepts, opens_local) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)', [id, ...v, path, kind, name, lat, lng, path, nonprofit, closes, p.currency, type, accepts, opens]); return id;
    };
    const person = (login: string, role: string, name: string, place: string | null, at = path) => owner.query('INSERT INTO people (id, tenant_id, region_id, country_code, org_path, role, login, display_name, password_hash, place_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)', [randomUUID(), ...v, at, role, `${login}-${key.toLowerCase()}`, name, hash, place]);
    const places: Record<string, string> = { donor: await party('donor', 'bakery', p.donor[0], p.donor[1], p.donor[2], null, null), charity: await party('receiver', 'charity', p.receiver[0], p.receiver[1], p.receiver[2], true, p.closes) };
    for (const [login, role] of [['donor', 'donor'], ['dispatcher', 'dispatcher'], ['dispatcher2', 'dispatcher'], ['volunteer', 'volunteer'], ['volunteer2', 'volunteer'], ['charity', 'charity'], ['admin', 'admin']] as const) await person(login, role, `Demo ${login.replace('2', ' 2')}`, places[role] ?? null, role === 'admin' && key !== 'EG2' ? path.split('.').slice(0, 2).join('.') : path);
    if (key === 'EG') {
      for (const [login, type, name, lat, lng] of MORE.sources) await person(login, 'donor', `Demo ${login}`, await party('donor', type, name, lat, lng, null, null));
      for (const [login, type, name, lat, lng, nonprofit, accepts, opens, closes] of MORE.destinations) await person(login, 'charity', `Demo ${login}`, await party('receiver', type, name, lat, lng, nonprofit, closes, accepts, opens));
    }
    out[key] = ids;
  };
  for (const [key, p] of Object.entries(PLACES) as [Exclude<keyof DemoIds, 'EG2' | 'GB2'>, (typeof PLACES)[keyof typeof PLACES]][]) {
    const ids = { tenantId: randomUUID(), regionId: randomUUID(), countryCode: p.country };
    await owner.query('INSERT INTO tenants VALUES ($1,$2)', [ids.tenantId, `Demo ${p.region}`]);
    await owner.query('INSERT INTO regions VALUES ($1,$2,$3,$4,$5,$6,$7)', [ids.regionId, ids.tenantId, p.country, p.region, p.zone, p.locale, p.residency]);
    await add(key, p, ids, p.path);
    if (key === 'EG') await add('EG2', p, ids, 'eg.alexandria.smouha'); // a second branch of the same region
  }
  const leeds = { tenantId: out.EG!.tenantId, regionId: randomUUID(), countryCode: 'GB' };
  await owner.query('INSERT INTO regions VALUES ($1,$2,$3,$4,$5,$6,$7)', [leeds.regionId, leeds.tenantId, 'GB', LEEDS.region, LEEDS.zone, LEEDS.locale, LEEDS.residency]);
  await add('GB2', LEEDS, leeds, LEEDS.path);
  await owner.query("INSERT INTO overseers (person_id) SELECT id FROM people WHERE login = 'admin-eg' AND tenant_id = $1", [leeds.tenantId]);
  return out as DemoIds;
}
