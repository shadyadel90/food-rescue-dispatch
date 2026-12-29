import type { Pool } from 'pg';
import { withScope } from '@frd/db';
import { addDays, CLOSED, localParts, zonedToUtc, type Status } from '@frd/domain';
import type { Person } from './service.ts';

/** Offers of some days between one source and one destination. The columns are fixed by the function in 020_overview.sql. */
export interface Count { country: string; area: string; source: string | null; /** Null while nobody has proposed one. */ destination: string | null; offers: number; delivered: number; refused: number; /** Null where nobody wrote a number. */ served: number | null; waiting: number }
/** An offer that is still open, and where the food is. A name is there only if row security shows that person to whoever asks. */
export interface OpenRun { id: string; status: Status; area: string | null; source: string; destination: string | null; holder: 'source' | 'volunteer' | 'destination'; person: string | null; since: string; late: 'receipt' | 'due' | null }
export interface ReceivedRun { id: string; area: string | null; source: string; destination: string; person: string | null; at: string; served: number | null }
export interface Operations { now: string; open: OpenRun[]; /** There are more open offers than the page shows. */ more: boolean; received: ReceivedRun[] }

const SHUT = CLOSED.map((s) => `'${s}'`).join(', '), MOST = 200;
/** Names come through row security like every other row, so somebody who may not see a person gets none. */
const NAMES = `LEFT JOIN parties s ON s.id = o.source_id LEFT JOIN parties d ON d.id = o.destination_id LEFT JOIN org_nodes n ON n.path = o.org_path LEFT JOIN people p ON p.anonymized_at IS NULL AND p.id =`;

export class OverviewService {
  readonly #pool: Pool; readonly #now: () => number;
  constructor(pool: Pool, now: () => number) { this.#pool = pool; this.#now = now; }

  allowed(who: Pick<Person, 'scope'>): Promise<boolean> { return withScope(this.#pool, who.scope, async (c) => (await c.query<{ ok: boolean }>('SELECT overview_org() IS NOT NULL AS ok')).rows[0]!.ok); }
  /** Gives the right to somebody the admin manages, or takes it back. The function in Postgres asks who is asking. */
  give(who: Pick<Person, 'scope'>, id: string, allowed: boolean): Promise<boolean> { return withScope(this.#pool, who.scope, async (c) => (await c.query<{ ok: boolean }>('SELECT set_overview(id, $2) AS ok FROM people WHERE id = $1', [id, allowed])).rows[0]?.ok ?? false); }
  counts(who: Pick<Person, 'scope'>, days: number): Promise<Count[]> {
    return withScope(this.#pool, who.scope, async (c) => {
      const now = new Date(this.#now()), zone = (await c.query<{ time_zone: string }>('SELECT time_zone FROM regions')).rows[0]!.time_zone;
      // The first day is the reader's. The last is the latest date anywhere, so an area where it is already tomorrow is not cut short.
      return (await c.query<Count>('SELECT * FROM overview_counts($1, $2, $3)', [addDays(localParts(now.toISOString(), zone).date, 1 - days), new Date(now.getTime() + 14 * 3_600_000).toISOString().slice(0, 10), now])).rows;
    });
  }
  /** One area, or the areas of an admin. What was received is looked for among the offers of the last week. */
  operations(who: Person): Promise<Operations> {
    return withScope(this.#pool, who.scope, async (c) => {
      const now = new Date(this.#now()).toISOString(), zone = (await c.query<{ time_zone: string }>('SELECT time_zone FROM regions')).rows[0]!.time_zone, midnight = zonedToUtc(localParts(now, zone).date, 0, 0, zone);
      await c.query('SET LOCAL enable_sort = off'); // as the lists do: walk the index, and do not read the whole area
      const open = (await c.query<Omit<OpenRun, 'holder' | 'since' | 'late'> & { made: Date; picked: string | null; came: string | null; due: Date | null; overdue: boolean }>(`SELECT o.id, o.status, n.code AS area, s.name AS source, d.name AS destination, p.display_name AS person, o.created_at AS made, o.state -> 'handover' ->> 'at' AS picked, o.state -> 'arrival' ->> 'at' AS came, o.due_at AS due, coalesce(o.state -> 'receiptOverdue' = 'true', false) AS overdue
        FROM offers o ${NAMES} o.volunteer_id::uuid WHERE o.status NOT IN (${SHUT}) AND o.counted ORDER BY o.created_at DESC, o.id DESC LIMIT ${MOST + 1}`)).rows;
      const received = (await c.query<Omit<ReceivedRun, 'at'> & { at: Date }>(`SELECT o.id, n.code AS area, s.name AS source, d.name AS destination, p.display_name AS person, (o.state -> 'receipt' ->> 'at')::timestamptz AS at, (SELECT v.people FROM served v WHERE v.offer_id = o.id ORDER BY v.id DESC LIMIT 1) AS served
        FROM offers o ${NAMES} (o.state -> 'receipt' ->> 'userId')::uuid WHERE o.status = 'RECEIVED' AND o.counted AND o.created_at >= $1::timestamptz - interval '7 days' AND (o.state -> 'receipt' ->> 'at')::timestamptz >= $1 ORDER BY o.created_at DESC, o.id DESC LIMIT ${MOST}`, [midnight])).rows;
      const runs = open.slice(0, MOST).map(({ made, picked, came, due, overdue, person, ...o }): OpenRun => {
        const holder = o.status !== 'PICKED_UP' ? 'source' : came ? 'destination' : 'volunteer';
        return { ...o, holder, person: holder === 'volunteer' ? person : null, since: (holder === 'destination' ? came : holder === 'volunteer' ? picked : null) ?? made.toISOString(), late: overdue || (due && due.toISOString() <= now && o.status === 'PICKED_UP') ? 'receipt' : due && due.toISOString() <= now ? 'due' : null };
      });
      return { now, open: runs.sort((a, b) => Number(!!b.late) - Number(!!a.late) || a.since.localeCompare(b.since)), more: open.length > MOST, received: received.map((r) => ({ ...r, at: r.at.toISOString() })).sort((a, b) => b.at.localeCompare(a.at)) };
    });
  }
}
