import { createHmac, randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { validate } from '@frd/ai';
import { CARD_IDS, cardsToRepeat, DESTINATION_TYPES, SOURCE_TYPES, TRAINING, type CardId, type FoodKind, type PlaceType, type Training } from '@frd/domain';
import { withScope, type DbScope } from '@frd/db';
import type { PasswordHasher } from '@frd/platform';
import { insertPlace } from './admin.ts';
import type { Person } from './service.ts';
import { ABOUT, bool, fitting, isSource, isUuid, LOGIN, named, obj, pick, text } from './validate.ts';

export const WANTS = ['volunteer', 'source', 'destination'] as const, REFUSALS = ['not_needed', 'not_known', 'twice', 'other'] as const;
export type Wants = (typeof WANTS)[number];
/** What an applicant writes about a place. The admin looks for it on a map. */
export interface PlaceNote { type: PlaceType; name: string; where: string }
export interface JoinInput { area: string; wants: Wants; name: string; login: string; password: string; place?: PlaceNote }
export interface Application { area: string; wants: Wants; place: PlaceNote | null; at: string; state: 'waiting' | 'approved' | 'refused'; decidedAt: string | null; reason: (typeof REFUSALS)[number] | null }
export interface AdminApplication extends Application { id: string; name: string; login: string | null; branch: string; /** Passed the cards that count today. */ trained: boolean }
export type NewPlace = { type: PlaceType; name: string; lat: number; lng: number; accepts: FoodKind[]; opens: string | null; closes: string | null; nonprofit: boolean | null };
export type Decision = { decision: 'refuse'; reason: (typeof REFUSALS)[number] } | { decision: 'approve'; placeId?: string; place?: NewPlace };

const NOTE = obj({ type: pick([...SOURCE_TYPES, ...DESTINATION_TYPES]), name: text(120), where: text(200) });
const JOIN = obj({ area: text(40), wants: pick(WANTS), name: text(80), login: text(40), password: text(200), place: NOTE }, ['place']);
/** There is no field for a role. A volunteer brings no place, and the other two bring one of their own side. */
export const parseJoin = (b: unknown): JoinInput | null => {
  const p = b as JoinInput;
  return validate(b, JOIN).length === 0 && named(p.name) && LOGIN.test(p.login) && p.password.length >= 12
    && (p.wants === 'volunteer' ? p.place === undefined : p.place !== undefined && named(p.place.name) && named(p.place.where) && isSource(p.place.type) === (p.wants === 'source')) ? p : null;
};
export const parseAnswers = (b: unknown): { version: string; answers: Partial<Record<CardId, number>> } | null =>
  (validate(b, obj({ version: text(20), answers: obj(Object.fromEntries(CARD_IDS.map((id) => [id, { type: 'integer', minimum: 0, maximum: 9 }])), [...CARD_IDS]) })).length === 0 ? (b as { version: string; answers: Partial<Record<CardId, number>> }) : null);
export const parseDecision = (b: unknown): Decision | null => {
  if (validate(b, obj({ decision: pick(['refuse']), reason: pick(REFUSALS) })).length === 0) return b as Decision;
  const p = b as { placeId?: string; place?: NewPlace };
  return validate(b, obj({ decision: pick(['approve']), placeId: text(40), place: obj(ABOUT) }, ['placeId', 'place'])).length === 0 && !(p.placeId && p.place) && (p.placeId === undefined || isUuid(p.placeId)) && (p.place === undefined || fitting(p.place)) ? (b as Decision) : null;
};
export const parseOpen = (b: unknown): boolean | null => (validate(b, obj({ open: bool })).length === 0 ? (b as { open: boolean }).open : null);

/** People who ask to join. The database makes the applicant and gives the real role. This code never writes either. */
export class JoinService {
  readonly #pool: Pool; readonly #hasher: PasswordHasher; readonly #now: () => number; readonly #secret: string;
  constructor(pool: Pool, hasher: PasswordHasher, now: () => number, secret: string) { this.#pool = pool; this.#hasher = hasher; this.#now = now; this.#secret = secret; }
  #iso(): string { return new Date(this.#now()).toISOString(); }

  async areas(): Promise<{ code: string; country: string; practice?: true }[]> { return (await this.#pool.query<{ code: string; country: string; practice: boolean }>('SELECT code, country, practice FROM join_areas()')).rows.map(({ practice, ...a }) => (practice ? { ...a, practice } : a)); }
  /** Counted for the area and not for the login, because someone who floods the form brings a new login each time. A form that was sent stays counted. The tries of people who sign in are not touched. */
  async apply(p: JoinInput): Promise<'ok' | 'area_not_open' | 'too_many_tries' | 'login_taken'> {
    const area = p.area.trim().toLowerCase();
    if (!(await this.areas()).some((a) => a.code === area)) return 'area_not_open';
    const key = createHmac('sha256', this.#secret).update(`join ${area}`).digest();
    if (!(await this.#pool.query<{ ok: boolean }>("SELECT take_sign_in_try($1, $2, 20, '15 minutes') AS ok", [key, this.#iso()])).rows[0]!.ok) return 'too_many_tries';
    const hash = await this.#hasher.hash(p.password);
    const place = p.place && { type: p.place.type, name: p.place.name.trim(), where: p.place.where.trim() };
    try { return (await this.#pool.query<{ ok: boolean }>('SELECT apply_to_join($1, $2, $3, $4, $5, $6, $7, $8) AS ok', [randomUUID(), area, p.wants, p.login.toLowerCase(), p.name.trim(), hash, place ?? null, this.#iso()])).rows[0]!.ok ? 'ok' : 'area_not_open'; }
    catch (e) { if ((e as { code?: string; constraint?: string }).code === '23505' && (e as { constraint?: string }).constraint?.includes('login')) return 'login_taken'; throw e; }
  }
  async mine(s: DbScope): Promise<Application | null> {
    return withScope(this.#pool, s, async (c) => (await c.query<Application>('SELECT area, wants, place, at, state, decided_at AS "decidedAt", reason FROM applications WHERE person_id = $1', [s.userId])).rows[0] ?? null);
  }
  async training(s: DbScope): Promise<{ passed: boolean; training: Training }> {
    return { passed: await withScope(this.#pool, s, async (c) => (await c.query('SELECT 1 FROM training_passes WHERE person_id = $1 AND version = $2', [s.userId, TRAINING.version])).rowCount === 1), training: TRAINING };
  }
  /** Marked here and not in the browser. Only a pass is kept. */
  async answer(s: DbScope, answers: Partial<Record<CardId, number>>): Promise<{ passed: boolean; wrong: CardId[] }> {
    const wrong = cardsToRepeat(answers);
    if (wrong.length === 0) await withScope(this.#pool, s, (c) => c.query('INSERT INTO training_passes (person_id, tenant_id, region_id, country_code, version, at) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING', [s.userId, s.tenantId, s.regionId, s.countryCode, TRAINING.version, this.#iso()]));
    return { passed: wrong.length === 0, wrong };
  }

  list(who: Person): Promise<AdminApplication[]> {
    return withScope(this.#pool, who.scope, async (c) => (await c.query<AdminApplication>(`SELECT a.person_id AS id, p.display_name AS name, p.login, a.area, a.org_path::text AS branch, a.wants, a.place, a.at, a.state, a.decided_at AS "decidedAt", a.reason,
        EXISTS (SELECT 1 FROM training_passes t WHERE t.person_id = a.person_id AND t.version = $1) AS trained
      FROM applications a JOIN people p ON p.id = a.person_id ORDER BY a.state <> 'waiting', coalesce(a.decided_at, a.at) DESC LIMIT 200`, [TRAINING.version])).rows);
  }
  /** The place and the person are saved together, so a refused approval leaves no place behind. */
  decide(who: Person, id: string, d: Decision): Promise<boolean> {
    return withScope(this.#pool, who.scope, async (c) => {
      let place = d.decision === 'approve' ? d.placeId ?? null : null;
      if (d.decision === 'approve' && d.place) {
        const a = (await c.query<{ wants: Wants; branch: string }>('SELECT wants, org_path::text AS branch FROM applications WHERE person_id = $1', [id])).rows[0];
        if (!a) return false;
        if (a.wants === 'volunteer' || isSource(d.place.type) !== (a.wants === 'source')) throw Object.assign(new Error('not a place of this branch'), { code: '23514' });
        place = await insertPlace(c, who, { ...d.place, kind: a.wants === 'source' ? 'donor' : 'receiver', branch: a.branch });
      }
      return (await c.query<{ ok: boolean }>('SELECT decide_application($1, $2, $3, $4, $5, $6) AS ok', [id, d.decision === 'approve', d.decision === 'refuse' ? d.reason : null, place, TRAINING.version, this.#iso()])).rows[0]!.ok;
    });
  }
  setOpen(who: Person, path: string, open: boolean): Promise<boolean> { return withScope(this.#pool, who.scope, async (c) => (await c.query('UPDATE org_nodes SET open_to_join = $2 WHERE path = $1 AND in_org(path)', [path, open])).rowCount === 1); }
}
