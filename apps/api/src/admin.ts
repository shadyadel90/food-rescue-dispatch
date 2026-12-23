import { randomBytes, randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { withScope } from '@frd/db';
import { COUNTRY_PROFILES, type Role } from '@frd/domain';
import type { PasswordHasher } from '@frd/platform';
import type { Person } from './service.ts';
import type { BranchInput, PersonChange, PersonInput } from './validate.ts';

export interface Account { id: string; name: string; login: string | null; role: Role; branch: string; closed: boolean; mustChange: boolean; you: boolean }
export interface Branch { path: string; code: string | null; people: number; donor: Party | null; receiver: (Party & { closes: string | null; nonprofit: boolean | null }) | null }
export interface Party { id: string; name: string; lat: number; lng: number }
export interface AdminEntry { at: string; action: string; actorId: string | null; delta: Record<string, unknown> }

/** Readable aloud and long enough to resist guessing: 60 bits, with no letter that looks like a digit. */
export const oneTimePassword = (): string => { const set = 'abcdefghjkmnpqrstuvwxyz23456789', b = randomBytes(12); return [...b].map((x, i) => `${i > 0 && i % 4 === 0 ? '-' : ''}${set[x % set.length]}`).join(''); };

/** What an admin does. Every query runs as that admin, so row security and the triggers in 011_admin.sql decide too. */
export class AdminService {
  readonly #pool: Pool; readonly #hasher: PasswordHasher; readonly #now: () => number;
  constructor(pool: Pool, hasher: PasswordHasher, now: () => number) { this.#pool = pool; this.#hasher = hasher; this.#now = now; }

  people(who: Person): Promise<Account[]> {
    return withScope(this.#pool, who.scope, async (c) => (await c.query<Account>(`SELECT id, display_name AS name, login, role, org_path::text AS branch, closed_at IS NOT NULL AS closed, must_change AS "mustChange", id = $1 AS you
      FROM people WHERE anonymized_at IS NULL ORDER BY closed_at IS NOT NULL, org_path, role, display_name LIMIT 500`, [who.scope.userId])).rows);
  }
  /** The password is shown once, to the admin who passes it on. Only its hash is stored. */
  async addPerson(who: Person, p: PersonInput): Promise<{ id: string; password: string }> {
    const id = randomUUID(), password = oneTimePassword(), hash = await this.#hasher.hash(password), s = who.scope;
    await withScope(this.#pool, s, (c) => c.query('INSERT INTO people (id, tenant_id, region_id, country_code, org_path, role, login, display_name, password_hash, must_change) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,true)', [id, s.tenantId, s.regionId, s.countryCode, p.branch, p.role, p.login.toLowerCase(), p.name.trim(), hash]));
    return { id, password };
  }
  changePerson(who: Person, id: string, p: PersonChange): Promise<boolean> {
    return withScope(this.#pool, who.scope, async (c) => (await c.query(`UPDATE people SET display_name = coalesce($2, display_name), role = coalesce($3, role), org_path = coalesce($4::ltree, org_path),
      closed_at = CASE WHEN $5::boolean IS NULL THEN closed_at WHEN $5 THEN coalesce(closed_at, $6) END WHERE id = $1 AND anonymized_at IS NULL`, [id, p.name?.trim() ?? null, p.role ?? null, p.branch ?? null, p.closed ?? null, new Date(this.#now()).toISOString()])).rowCount === 1);
  }
  async newPassword(who: Person, id: string): Promise<string | null> {
    const password = oneTimePassword(), hash = await this.#hasher.hash(password);
    return await withScope(this.#pool, who.scope, async (c) => (await c.query('UPDATE people SET password_hash = $2, must_change = true WHERE id = $1 AND anonymized_at IS NULL', [id, hash])).rowCount === 1) ? password : null;
  }

  branches(who: Person): Promise<Branch[]> {
    return withScope(this.#pool, who.scope, async (c) => (await c.query<Branch>(`SELECT n.path::text, n.code, (SELECT count(*)::int FROM people p WHERE p.org_path = n.path AND p.closed_at IS NULL AND p.anonymized_at IS NULL) AS people,
        (SELECT jsonb_build_object('id', x.id, 'name', x.name, 'lat', x.lat, 'lng', x.lng) FROM parties x WHERE x.org_path = n.path AND x.kind = 'donor' LIMIT 1) AS donor,
        (SELECT jsonb_build_object('id', x.id, 'name', x.name, 'lat', x.lat, 'lng', x.lng, 'nonprofit', x.nonprofit, 'closes', to_char(x.closes_local, 'HH24:MI')) FROM parties x WHERE x.org_path = n.path AND x.kind = 'receiver' LIMIT 1) AS receiver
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
      const a = await c.query("UPDATE parties SET name = $2, lat = $3, lng = $4 WHERE org_path = $1 AND kind = 'donor'", [path, b.donor.name.trim(), b.donor.lat, b.donor.lng]);
      const r = await c.query("UPDATE parties SET name = $2, lat = $3, lng = $4, nonprofit = $5, closes_local = $6 WHERE org_path = $1 AND kind = 'receiver'", [path, b.receiver.name.trim(), b.receiver.lat, b.receiver.lng, b.receiver.nonprofit, b.receiver.closes]);
      return a.rowCount === 1 && r.rowCount === 1;
    });
  }
  log(who: Person): Promise<AdminEntry[]> {
    // An admin of one branch reads about that branch, and about what they did themselves.
    return withScope(this.#pool, who.scope, async (c) => (await c.query<AdminEntry>(`SELECT at, action, actor_id AS "actorId", delta FROM audit_log a WHERE offer_id IS NULL AND actor_kind = 'human'
      AND (actor_id = $1 OR in_org((delta ->> 'branch')::ltree) OR EXISTS (SELECT 1 FROM people p WHERE p.id = (a.delta ->> 'person')::uuid)) ORDER BY seq DESC LIMIT 50`, [who.scope.userId])).rows);
  }
  /** The old password is asked for again, so an open screen is not enough to take an account over. */
  async ownPassword(who: Person, old: string, fresh: string): Promise<'ok' | 'wrong_password' | 'same_password'> {
    const row = await withScope(this.#pool, who.scope, async (c) => (await c.query<{ password_hash: string | null }>('SELECT password_hash FROM people WHERE id = $1', [who.scope.userId])).rows[0]);
    if (!row?.password_hash || !(await this.#hasher.verify(row.password_hash, old))) return 'wrong_password';
    if (old === fresh) return 'same_password';
    const hash = await this.#hasher.hash(fresh);
    // Only while the old password is still the one that was checked. An admin may have set a new one since.
    const done = await withScope(this.#pool, who.scope, (c) => c.query('UPDATE people SET password_hash = $2, must_change = false WHERE id = $1 AND password_hash = $3', [who.scope.userId, hash, row.password_hash]));
    return done.rowCount === 1 ? 'ok' : 'wrong_password';
  }
}
/** What the database said, as a word for the page. Anything else is a fault and stays one. */
export function adminRefusal(e: unknown): string | null {
  const x = e as { code?: string; constraint?: string; message?: string };
  if (x.code === '23505') return x.constraint?.includes('login') ? 'login_taken' : 'branch_taken';
  if (x.code === '42501') return 'outside_your_area';
  if (x.code === '23514') return /own role/.test(x.message ?? '') ? 'own_account' : /has to be left/.test(x.message ?? '') ? 'last_admin' : 'not_valid';
  return null;
}
