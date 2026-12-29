import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { LOGINS, migrate, poolFor, withScope, type DbScope } from '../src/index.ts';

const base = process.env['FRD_ADMIN_DATABASE_URL'];
if (!base) throw new Error('Run the database tests with: npm run test:db');
/** A fresh database for each test file. `plain` gives it to an ordinary login, as a hosted Postgres does: no superuser, and held by row security. */
export async function freshDb(o: { plain?: boolean } = {}) {
  const name = `t_${randomUUID().replaceAll('-', '')}`, u = new URL(base!);
  const admin = new pg.Client({ connectionString: base }); await admin.connect();
  if (o.plain) {
    u.username = `o_${name}`; await admin.query(`CREATE ROLE ${u.username} LOGIN NOSUPERUSER NOBYPASSRLS CREATEROLE`);
    // The logins are shared by the whole cluster and exist already. The owner gets over them what Postgres 16 gives to whoever makes them.
    for (const l of LOGINS) await admin.query(`DO $$ BEGIN CREATE ROLE ${l} LOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$; GRANT ${l} TO ${u.username} WITH ADMIN TRUE, INHERIT FALSE, SET FALSE`);
  }
  await admin.query(`CREATE DATABASE ${name} ${o.plain ? `OWNER ${u.username}` : ''}`); await admin.end();
  u.pathname = `/${name}`; const url = u.toString();
  await migrate(url);
  const owner = new pg.Pool({ connectionString: url, max: 2 }), app = poolFor(url, 'frd_app'), rules = poolFor(url, 'frd_rules'), ai = poolFor(url, 'frd_ai'), audit = poolFor(url, 'frd_audit'), timer = poolFor(url, 'frd_timer');
  return { url, owner, app, rules, ai, audit, timer, close: () => Promise.all([owner, app, rules, ai, audit, timer].map((p) => p.end())) };
}
export type Db = Awaited<ReturnType<typeof freshDb>>;
export interface Seeded { scope: DbScope; dispatcher: string; volunteer: string; donorPerson: string; charityPerson: string; donorParty: string; receiver: string }
/** Seeds one tenant, region and branch with invented people. Runs as the superuser that owns the throwaway cluster. */
export async function seed(db: Db, o: { tenantId?: string; regionId?: string; country?: string; path?: string; addRegion?: boolean } = {}): Promise<Seeded> {
  const tenantId = o.tenantId ?? randomUUID(), regionId = o.regionId ?? randomUUID(), country = o.country ?? 'EG', path = o.path ?? `${country.toLowerCase()}.city.a`;
  const q = (s: string, v: unknown[]) => db.owner.query(s, v);
  await q('INSERT INTO tenants VALUES ($1, $2) ON CONFLICT DO NOTHING', [tenantId, 'Demo tenant']);
  await q("INSERT INTO regions VALUES ($1, $2, $3, 'Demo region', 'Africa/Cairo', 'ar-EG', 'me-central') ON CONFLICT DO NOTHING", [regionId, tenantId, country]);
  const person = async (role: string) => { const id = randomUUID(); await q('INSERT INTO people (id, tenant_id, region_id, country_code, org_path, role, login, display_name, phone_e164) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)', [id, tenantId, regionId, country, path, role, `${role}-${id.slice(0, 6)}`, 'Invented person', '+201005550123']); return id; };
  const party = async (kind: string) => { const id = randomUUID(); await q("INSERT INTO parties (id, tenant_id, region_id, country_code, org_path, kind, name, lat, lng, cell, nonprofit, closes_local) VALUES ($1,$2,$3,$4,$5,$6,'Invented party',31.2,29.9,'d1',true,'21:00')", [id, tenantId, regionId, country, path, kind]); return id; };
  const donorParty = await party('donor'), receiver = await party('receiver'); // first, so that the donor and the charity person get them
  const dispatcher = await person('dispatcher'), volunteer = await person('volunteer'), donorPerson = await person('donor'), charityPerson = await person('charity');
  return { scope: { tenantId, regionId, countryCode: country, orgPath: path, userId: dispatcher }, dispatcher, volunteer, donorPerson, charityPerson, donorParty, receiver };
}
export const LINE = { lineId: 'l1', itemCode: 'fino_roll', quantity: 40, unit: 'piece', fillings: [], needsChilling: false, bakedAt: '2026-12-23T04:00:00.000Z', printedDate: null, allergens: ['gluten_wheat'], allergenCheckExhausted: false, packaged: true, packagingDamaged: false, leftUnattended: false, servedBefore: false, homeMade: false, spoilage: [], qualityInspection: null };
export async function newOffer(db: Db, s: DbScope, key: string = randomUUID()): Promise<string> {
  const id = randomUUID();
  // It goes from the source to the destination of its branch, where there is one.
  const side = (kind: string) => `(SELECT id FROM parties WHERE kind = '${kind}' AND org_path = $5::ltree ORDER BY name, id LIMIT 1)`;
  await withScope(db.app, s, (c) => c.query(`INSERT INTO offers (id, tenant_id, region_id, country_code, org_path, client_key, status, state) VALUES ($1,$2,$3,$4,$5,$6,'CAPTURED',jsonb_build_object('lines', '[]'::jsonb, 'donorId', ${side('donor')}, 'receiverId', ${side('receiver')}))`, [id, s.tenantId, s.regionId, s.countryCode, s.orgPath, key]));
  return id;
}
/** Saves an offer the way the API does: the offer, then an event by the person signed in. The facts were stated by somebody else. */
export const setFacts = (db: Db, s: DbScope, id: string, status: string, version: number, lines: object[], state: object = {}) => withScope(db.app, s, async (c) => {
  await c.query("UPDATE offers SET status=$2, facts_version=$3, state=jsonb_build_object('donorId', state -> 'donorId', 'receiverId', state -> 'receiverId') || $4 WHERE id=$1", [id, status, version, { lines, confirmedBy: { userId: '00000000-0000-0000-0000-00000000d001' }, ...state }]);
  await c.query("INSERT INTO offer_events (offer_id, seq, tenant_id, region_id, country_code, at, type, from_status, to_status, actor_kind, actor, attribution, detail) SELECT $1, coalesce(max(seq), 0) + 1, $2, $3, $4, now(), 'test_step', $5, $5, 'human', $6, 'HUMAN', '{}' FROM offer_events WHERE offer_id = $1", [id, s.tenantId, s.regionId, s.countryCode, status, { kind: 'human', role: 'dispatcher', userId: s.userId }]);
});
export const addResult = (db: Db, s: DbScope, id: string, version: number, decision: string, lines: { lineId: string }[], role: 'rules' | 'app' | 'ai' = 'rules') => withScope(db[role], s, (c) => c.query("INSERT INTO rule_results (offer_id, tenant_id, region_id, country_code, facts_version, facts, decision, report, pack_id, pack_version) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'p','1')", [id, s.tenantId, s.regionId, s.countryCode, version, JSON.stringify(lines), decision, { lines: lines.map((l) => ({ lineId: l.lineId, decision })) }]));
export const approve = (db: Db, s: DbScope, id: string, version: number, who: string) => withScope(db.app, s, (c) => c.query('INSERT INTO approvals (offer_id, tenant_id, region_id, country_code, facts_version, dispatcher_id) VALUES ($1,$2,$3,$4,$5,$6)', [id, s.tenantId, s.regionId, s.countryCode, version, who]));
export const PICKED = '2026-12-23T12:00:00.000Z';
export const reportOf = (lines: Record<string, 'ALLOW' | 'BLOCK'>, arrivedAt: string) => ({ arrivedAt, pickedUpAt: PICKED, lines: Object.entries(lines).map(([lineId, decision]) => ({ lineId, decision })), results: [] });
export const addArrival = (db: Db, s: DbScope, id: string, arrivedAt: string, lines: Record<string, 'ALLOW' | 'BLOCK'>, role: 'rules' | 'app' | 'ai' = 'rules', pickedAt = PICKED) => withScope(db[role], s, (c) => c.query('INSERT INTO arrival_results (offer_id, tenant_id, region_id, country_code, picked_up_at, arrived_at, report) VALUES ($1,$2,$3,$4,$5,$6,$7)', [id, s.tenantId, s.regionId, s.countryCode, pickedAt, arrivedAt, reportOf(lines, arrivedAt)]));
/** What the state of an offer holds once the food is with the volunteer, and once somebody has signed. */
export const pickedUp = (counts: Record<string, number>) => ({ handover: { at: PICKED, counts } });
export const signed = (counts: Record<string, number>, arrivedAt: string, lines: Record<string, 'ALLOW' | 'BLOCK'>, received: Record<string, number>) => ({ ...pickedUp(counts), arrival: { at: arrivedAt, by: 'x', how: 'code', report: reportOf(lines, arrivedAt) }, receipt: { result: 'received', lines: Object.fromEntries(Object.entries(received).map(([k, n]) => [k, { received: n }])) } });
/** From a run that was taken to a signature, ten minutes on the road. */
export async function carry(db: Db, s: DbScope, id: string, version: number, lines: (object & { lineId: string })[], state: object = {}): Promise<void> {
  const at = '2026-12-23T12:10:00.000Z', all = <T>(x: T) => Object.fromEntries(lines.map((l) => [l.lineId, x]));
  await setFacts(db, s, id, 'PICKED_UP', version, lines, { ...pickedUp(all(5)), ...state }); await addArrival(db, s, id, at, all('ALLOW'));
  await setFacts(db, s, id, 'RECEIVED', version, lines, { ...signed(all(5), at, all('ALLOW'), all(5)), ...state });
}
