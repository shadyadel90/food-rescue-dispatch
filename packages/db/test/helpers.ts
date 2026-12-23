import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { migrate, poolFor, withScope, type DbScope } from '../src/index.ts';

const base = process.env['FRD_ADMIN_DATABASE_URL'];
if (!base) throw new Error('Run the database tests with: npm run test:db');
/** A fresh database for each test file. */
export async function freshDb() {
  const name = `t_${randomUUID().replaceAll('-', '')}`;
  const admin = new pg.Client({ connectionString: base }); await admin.connect(); await admin.query(`CREATE DATABASE ${name}`); await admin.end();
  const u = new URL(base!); u.pathname = `/${name}`; const url = u.toString();
  await migrate(url);
  const owner = new pg.Pool({ connectionString: url, max: 2 }), app = poolFor(url, 'frd_app'), rules = poolFor(url, 'frd_rules'), ai = poolFor(url, 'frd_ai'), audit = poolFor(url, 'frd_audit'), timer = poolFor(url, 'frd_timer');
  return { url, owner, app, rules, ai, audit, timer, close: () => Promise.all([owner, app, rules, ai, audit, timer].map((p) => p.end())) };
}
export type Db = Awaited<ReturnType<typeof freshDb>>;
export interface Seeded { scope: DbScope; dispatcher: string; donorPerson: string; donorParty: string; receiver: string }
/** Seeds one tenant, region and branch with invented people. Runs as the superuser that owns the throwaway cluster. */
export async function seed(db: Db, o: { tenantId?: string; regionId?: string; country?: string; path?: string; addRegion?: boolean } = {}): Promise<Seeded> {
  const tenantId = o.tenantId ?? randomUUID(), regionId = o.regionId ?? randomUUID(), country = o.country ?? 'EG', path = o.path ?? `${country.toLowerCase()}.city.a`;
  const q = (s: string, v: unknown[]) => db.owner.query(s, v);
  await q('INSERT INTO tenants VALUES ($1, $2) ON CONFLICT DO NOTHING', [tenantId, 'Demo tenant']);
  await q("INSERT INTO regions VALUES ($1, $2, $3, 'Demo region', 'Africa/Cairo', 'ar-EG', 'me-central') ON CONFLICT DO NOTHING", [regionId, tenantId, country]);
  const person = async (role: string) => { const id = randomUUID(); await q('INSERT INTO people (id, tenant_id, region_id, country_code, org_path, role, login, display_name, phone_e164) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)', [id, tenantId, regionId, country, path, role, `${role}-${id.slice(0, 6)}`, 'Invented person', '+201005550123']); return id; };
  const party = async (kind: string) => { const id = randomUUID(); await q("INSERT INTO parties (id, tenant_id, region_id, country_code, org_path, kind, name, lat, lng, cell, nonprofit, closes_local) VALUES ($1,$2,$3,$4,$5,$6,'Invented party',31.2,29.9,'d1',true,'21:00')", [id, tenantId, regionId, country, path, kind]); return id; };
  const dispatcher = await person('dispatcher'), donorPerson = await person('donor');
  return { scope: { tenantId, regionId, countryCode: country, orgPath: path, userId: dispatcher }, dispatcher, donorPerson, donorParty: await party('donor'), receiver: await party('receiver') };
}
export const LINE = { lineId: 'l1', itemCode: 'fino_roll', quantity: 40, unit: 'piece', fillings: [], needsChilling: false, bakedAt: '2026-12-23T04:00:00.000Z', printedDate: null, allergens: ['gluten_wheat'], allergenCheckExhausted: false, packaged: true, packagingDamaged: false, leftUnattended: false, servedBefore: false, homeMade: false, spoilage: [], qualityInspection: null };
export async function newOffer(db: Db, s: DbScope, key: string = randomUUID()): Promise<string> {
  const id = randomUUID();
  await withScope(db.app, s, (c) => c.query("INSERT INTO offers (id, tenant_id, region_id, country_code, org_path, client_key, status, state) VALUES ($1,$2,$3,$4,$5,$6,'CAPTURED','{\"lines\":[]}')", [id, s.tenantId, s.regionId, s.countryCode, s.orgPath, key]));
  return id;
}
export const setFacts = (db: Db, s: DbScope, id: string, status: string, version: number, lines: object[]) => withScope(db.app, s, (c) => c.query('UPDATE offers SET status=$2, facts_version=$3, state=$4 WHERE id=$1', [id, status, version, { lines }]));
export const addResult = (db: Db, s: DbScope, id: string, version: number, decision: string, lines: { lineId: string }[], role: 'rules' | 'app' | 'ai' = 'rules') => withScope(db[role], s, (c) => c.query("INSERT INTO rule_results (offer_id, tenant_id, region_id, country_code, facts_version, facts, decision, report, pack_id, pack_version) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'p','1')", [id, s.tenantId, s.regionId, s.countryCode, version, JSON.stringify(lines), decision, { lines: lines.map((l) => ({ lineId: l.lineId, decision })) }]));
export const approve = (db: Db, s: DbScope, id: string, version: number, who: string) => withScope(db.app, s, (c) => c.query('INSERT INTO approvals (offer_id, tenant_id, region_id, country_code, facts_version, dispatcher_id) VALUES ($1,$2,$3,$4,$5,$6)', [id, s.tenantId, s.regionId, s.countryCode, version, who]));
