import { randomBytes, randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { withScope, type Client } from '@frd/db';
import { COUNTRY_PROFILES, type FoodKind, type PlaceType, type Role } from '@frd/domain';
import type { PasswordHasher } from '@frd/platform';
import type { Person } from './service.ts';
import type { BranchInput, PersonChange, PersonInput, PlaceChange, PlaceInput } from './validate.ts';

export interface Account { id: string; name: string; login: string | null; role: Role; branch: string; /** Where a donor or charity person belongs. */ place: string | null; closed: boolean; mustChange: boolean; you: boolean; /** Only for an admin who has the overview: whether this person has it too. */ overview?: boolean }
export interface Branch { path: string; code: string | null; people: number; donor: Party | null; receiver: (Party & { closes: string | null; nonprofit: boolean | null }) | null; /** Whether strangers can ask to join it. */ openToJoin: boolean }
/** A source or a destination, with what an admin has said about it. */
export interface AdminPlace { id: string; kind: 'donor' | 'receiver'; type: PlaceType; name: string; branch: string; lat: number; lng: number; accepts: FoodKind[]; opens: string | null; closes: string | null; nonprofit: boolean | null; closed: boolean; people: number }
export interface Party { id: string; name: string; lat: number; lng: number }
export interface AdminEntry { at: string; action: string; actorId: string | null; delta: Record<string, unknown> }

/** Readable aloud and long enough to resist guessing: 60 bits, with no letter that looks like a digit. */
export const oneTimePassword = (): string => { const set = 'abcdefghjkmnpqrstuvwxyz23456789', b = randomBytes(12); return [...b].map((x, i) => `${i > 0 && i % 4 === 0 ? '-' : ''}${set[x % set.length]}`).join(''); };

/** Also used by joining, where the place and the person who comes with it are saved together or not at all. */
export async function insertPlace(c: Client, who: Person, p: PlaceInput): Promise<string> {
  const s = who.scope, id = randomUUID();
  if ((await c.query('SELECT 1 FROM org_nodes WHERE path = $1 AND in_org(path)', [p.branch])).rowCount === 0) throw new NoBranch();
  await c.query('INSERT INTO parties (id, tenant_id, region_id, country_code, org_path, kind, name, lat, lng, cell, nonprofit, closes_local, currency, place_type, accepts, opens_local) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)', [id, s.tenantId, s.regionId, s.countryCode, p.branch, p.kind, p.name.trim(), p.lat, p.lng, p.branch, p.nonprofit, p.closes, COUNTRY_PROFILES[s.countryCode]!.currency, p.type, p.accepts, p.opens]);
  return id;
}
/** What an admin does. Every query runs as that admin, so row security and the triggers in 011_admin.sql decide too. */
export class AdminService {
  readonly #pool: Pool; readonly #hasher: PasswordHasher; readonly #now: () => number;
  constructor(pool: Pool, hasher: PasswordHasher, now: () => number) { this.#pool = pool; this.#hasher = hasher; this.#now = now; }

  /** Applicants have a list of their own. The apps on the phones read this one, and do not know the role. */
  people(who: Person): Promise<Account[]> {
    return withScope(this.#pool, who.scope, async (c) => (await c.query<Account & { overview: boolean | null }>(`SELECT id, display_name AS name, login, role, org_path::text AS branch, place_id AS place, closed_at IS NOT NULL AS closed, must_change AS "mustChange", id = $1 AS you, CASE WHEN (SELECT overview_org()) IS NOT NULL THEN id IN (SELECT overview_people()) END AS overview
      FROM people WHERE anonymized_at IS NULL AND role <> 'applicant' ORDER BY closed_at IS NOT NULL, org_path, role, display_name LIMIT 500`, [who.scope.userId])).rows.map(({ overview, ...p }) => (overview === null ? p : { ...p, overview })));
  }
  /** The password is shown once, to the admin who passes it on. Only its hash is stored. */
  async addPerson(who: Person, p: PersonInput): Promise<{ id: string; password: string }> {
    const id = randomUUID(), password = oneTimePassword(), hash = await this.#hasher.hash(password), s = who.scope;
    await withScope(this.#pool, s, (c) => c.query('INSERT INTO people (id, tenant_id, region_id, country_code, org_path, role, login, display_name, password_hash, must_change, place_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,true,$10)', [id, s.tenantId, s.regionId, s.countryCode, p.branch, p.role, p.login.toLowerCase(), p.name.trim(), hash, p.place ?? null]));
    return { id, password };
  }
  changePerson(who: Person, id: string, p: PersonChange): Promise<boolean> {
    return withScope(this.#pool, who.scope, async (c) => (await c.query(`UPDATE people SET display_name = coalesce($2, display_name), role = coalesce($3, role), org_path = coalesce($4::ltree, org_path), place_id = coalesce($7, place_id),
      closed_at = CASE WHEN $5::boolean IS NULL THEN closed_at WHEN $5 THEN coalesce(closed_at, $6) END WHERE id = $1 AND anonymized_at IS NULL`, [id, p.name?.trim() ?? null, p.role ?? null, p.branch ?? null, p.closed ?? null, new Date(this.#now()).toISOString(), p.place ?? null])).rowCount === 1);
  }
  async newPassword(who: Person, id: string): Promise<string | null> {
    const password = oneTimePassword(), hash = await this.#hasher.hash(password);
    return await withScope(this.#pool, who.scope, async (c) => (await c.query('UPDATE people SET password_hash = $2, must_change = true WHERE id = $1 AND anonymized_at IS NULL', [id, hash])).rowCount === 1) ? password : null;
  }

  branches(who: Person): Promise<Branch[]> {
    return withScope(this.#pool, who.scope, async (c) => (await c.query<Branch>(`SELECT n.path::text, n.code, n.open_to_join AS "openToJoin", (SELECT count(*)::int FROM people p WHERE p.org_path = n.path AND p.role <> 'applicant' AND p.closed_at IS NULL AND p.anonymized_at IS NULL) AS people,
        (SELECT jsonb_build_object('id', x.id, 'name', x.name, 'lat', x.lat, 'lng', x.lng) FROM parties x WHERE x.org_path = n.path AND x.kind = 'donor' AND x.closed_at IS NULL ORDER BY x.name, x.id LIMIT 1) AS donor,
        (SELECT jsonb_build_object('id', x.id, 'name', x.name, 'lat', x.lat, 'lng', x.lng, 'nonprofit', x.nonprofit, 'closes', to_char(x.closes_local, 'HH24:MI')) FROM parties x WHERE x.org_path = n.path AND x.kind = 'receiver' AND x.closed_at IS NULL ORDER BY x.name, x.id LIMIT 1) AS receiver
      FROM org_nodes n WHERE in_org(n.path) ORDER BY n.path`)).rows);
  }
  async addBranch(who: Person, b: BranchInput): Promise<string> {
    const s = who.scope, path = `${s.orgPath}.${b.code.replaceAll('-', '_')}`, currency = COUNTRY_PROFILES[s.countryCode]!.currency;
    await withScope(this.#pool, s, async (c) => {
      await c.query('INSERT INTO org_nodes (tenant_id, region_id, country_code, path, name, code) VALUES ($1,$2,$3,$4,$5,$6)', [s.tenantId, s.regionId, s.countryCode, path, b.code, b.code]);
      for (const [kind, p, nonprofit, closes] of [['donor', b.donor, null, null], ['receiver', b.receiver, b.receiver.nonprofit, b.receiver.closes]] as const)
        await c.query('INSERT INTO parties (id, tenant_id, region_id, country_code, org_path, kind, name, lat, lng, cell, nonprofit, closes_local, currency) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)', [randomUUID(), s.tenantId, s.regionId, s.countryCode, path, kind, p.name.trim(), p.lat, p.lng, path, nonprofit, closes, currency]);
    });
    return path;
  }
  changeBranch(who: Person, path: string, b: Omit<BranchInput, 'code'>): Promise<boolean> {
    return withScope(this.#pool, who.scope, async (c) => {
      const a = await c.query("UPDATE parties SET name = $2, lat = $3, lng = $4 WHERE org_path = $1 AND kind = 'donor' AND closed_at IS NULL", [path, b.donor.name.trim(), b.donor.lat, b.donor.lng]);
      const r = await c.query("UPDATE parties SET name = $2, lat = $3, lng = $4, nonprofit = $5, closes_local = $6 WHERE org_path = $1 AND kind = 'receiver' AND closed_at IS NULL", [path, b.receiver.name.trim(), b.receiver.lat, b.receiver.lng, b.receiver.nonprofit, b.receiver.closes]);
      if (a.rowCount! > 1 || r.rowCount! > 1) throw new SeveralPlaces(); // this form knows one of each, and it must not give several places the same name
      return a.rowCount === 1 && r.rowCount === 1;
    });
  }
  places(who: Person): Promise<AdminPlace[]> {
    return withScope(this.#pool, who.scope, async (c) => (await c.query<AdminPlace>(`SELECT id, kind, coalesce(place_type, CASE kind WHEN 'donor' THEN 'other' ELSE 'charity' END) AS type, name, org_path::text AS branch, lat, lng, accepts, to_char(opens_local, 'HH24:MI') AS opens, to_char(closes_local, 'HH24:MI') AS closes, nonprofit, closed_at IS NOT NULL AS closed,
        (SELECT count(*)::int FROM people p WHERE p.place_id = x.id AND p.closed_at IS NULL AND p.anonymized_at IS NULL) AS people
      FROM parties x ORDER BY closed_at IS NOT NULL, org_path, kind, name, id LIMIT 500`)).rows);
  }
  addPlace(who: Person, p: PlaceInput): Promise<string> { return withScope(this.#pool, who.scope, (c) => insertPlace(c, who, p)); }
  /** A type of the other side is refused by the table, so a source never turns into a destination. */
  changePlace(who: Person, id: string, p: PlaceChange): Promise<boolean> {
    return withScope(this.#pool, who.scope, async (c) => (await c.query('UPDATE parties SET name = $2, lat = $3, lng = $4, nonprofit = $5, closes_local = $6, opens_local = $7, place_type = $8, accepts = $9, closed_at = CASE WHEN $10 THEN coalesce(closed_at, $11) END WHERE id = $1',
      [id, p.name.trim(), p.lat, p.lng, p.nonprofit, p.closes, p.opens, p.type, p.accepts, p.closed, new Date(this.#now()).toISOString()])).rowCount === 1);
  }
  log(who: Person): Promise<AdminEntry[]> {
    // An admin of one branch reads about that branch, and about what they did themselves.
    return withScope(this.#pool, who.scope, async (c) => (await c.query<AdminEntry>(`SELECT at, action, actor_id AS "actorId", delta FROM audit_log a WHERE offer_id IS NULL AND actor_kind = 'human'
      AND (actor_id = $1 OR in_org((delta ->> 'branch')::ltree) OR EXISTS (SELECT 1 FROM people p WHERE p.id = (a.delta ->> 'person')::uuid)) ORDER BY seq DESC LIMIT 50`, [who.scope.userId])).rows);
  }
  /** The old password is asked for again, so an open screen is not enough to take an account over. */
  async ownPassword(who: Pick<Person, 'scope'>, old: string, fresh: string): Promise<'ok' | 'wrong_password' | 'same_password'> {
    const row = await withScope(this.#pool, who.scope, async (c) => (await c.query<{ password_hash: string | null }>('SELECT password_hash FROM people WHERE id = $1', [who.scope.userId])).rows[0]);
    if (!row?.password_hash || !(await this.#hasher.verify(row.password_hash, old))) return 'wrong_password';
    if (old === fresh) return 'same_password';
    const hash = await this.#hasher.hash(fresh);
    // Only while the old password is still the one that was checked. An admin may have set a new one since.
    const done = await withScope(this.#pool, who.scope, (c) => c.query('UPDATE people SET password_hash = $2, must_change = false WHERE id = $1 AND password_hash = $3', [who.scope.userId, hash, row.password_hash]));
    return done.rowCount === 1 ? 'ok' : 'wrong_password';
  }
}
class SeveralPlaces extends Error {}
class NoBranch extends Error {}
/** What the database said, as a word for the page. Anything else is a fault and stays one. */
export function adminRefusal(e: unknown): string | null {
  if (e instanceof SeveralPlaces) return 'several_places';
  if (e instanceof NoBranch) return 'outside_your_area';
  const x = e as { code?: string; constraint?: string; message?: string };
  if (x.code === '23505') return x.constraint?.includes('login') ? 'login_taken' : 'branch_taken';
  if (x.code === '42501') return 'outside_your_area';
  if (x.code === '23514') return /own role/.test(x.message ?? '') ? 'own_account' : /has to be left/.test(x.message ?? '') ? 'last_admin' : /not a place of this branch/.test(x.message ?? '') ? 'place_wrong' : /passed the training/.test(x.message ?? '') ? 'training_needed' : /already decided|no longer an applicant/.test(x.message ?? '') ? 'already_decided' : 'not_valid';
  return null;
}
