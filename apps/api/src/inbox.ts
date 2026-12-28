import type { Pool } from 'pg';
import { withScope } from '@frd/db';
import type { Person } from './service.ts';

/** What a note is about. The words are made in the app, so none are stored. */
export type NoteKind = 'look' | 'approve' | 'receipt' | 'answer' | 'receive' | 'run' | 'handover' | 'joining';
export interface InboxNote { id: string; kind: NoteKind; offer: string | null; /** The request to join, by the id of its page. */ request: string | null; at: string; read: boolean }
export interface Inbox { unread: number; notes: InboxNote[] }

const MOST = 50;
export const parseRead = (b: unknown): string[] | null => {
  const ids = (b as { ids?: unknown } | null)?.ids;
  return Array.isArray(ids) && Object.keys(b as object).length === 1 && ids.length > 0 && ids.length <= MOST && ids.every((x) => typeof x === 'string' && /^\d{1,18}$/.test(x)) ? (ids as string[]) : null;
};

/** The notes are written by Postgres in the save that causes them. Row security shows each person their own. */
export class InboxService {
  readonly #pool: Pool; readonly #now: () => number;
  constructor(pool: Pool, now: () => number) { this.#pool = pool; this.#now = now; }
  async list(who: Person): Promise<Inbox> {
    const rows = await withScope(this.#pool, who.scope, async (c) => (await c.query<InboxNote & { unread: number }>(`SELECT id::text, kind, offer_id AS offer, application_id AS request, at, read_at IS NOT NULL AS read, count(*) FILTER (WHERE read_at IS NULL) OVER ()::int AS unread
      FROM notifications WHERE person_id = $1 AND state <> 'SUPPRESSED' ORDER BY id DESC LIMIT ${MOST}`, [who.scope.userId])).rows);
    return { unread: rows[0]?.unread ?? 0, notes: rows.map(({ unread: _, ...n }) => n) };
  }
  /** A note that a save is just taking back is left to that save, so reading never makes an offer wait. */
  async read(who: Person, ids: string[]): Promise<void> {
    await withScope(this.#pool, who.scope, (c) => c.query('UPDATE notifications SET read_at = $2 WHERE id IN (SELECT id FROM notifications WHERE id = ANY($1::bigint[]) AND read_at IS NULL FOR UPDATE SKIP LOCKED)', [ids, new Date(this.#now()).toISOString()]));
  }
}
