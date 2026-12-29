import { withScope } from '@frd/db';
import { pushAddress, pushKeys, WebPush, type Log, type PushOptions, type PushTarget } from '@frd/platform';
import type { NoteKind } from './inbox.ts';
import type { Person, Pools } from './service.ts';
import { Timer } from './timer.ts';

export interface Device extends PushTarget { lang: 'en' | 'ar' }
const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const only = (x: Record<string, unknown>, ...keys: string[]) => Object.keys(x).every((k) => keys.includes(k));
export function parseDevice(b: unknown): Device | null {
  if (!isObject(b) || !only(b, 'endpoint', 'keys', 'lang') || typeof b['endpoint'] !== 'string' || (b['lang'] !== 'en' && b['lang'] !== 'ar')) return null;
  const k = b['keys'], url = pushAddress(b['endpoint']); if (!url || !isObject(k) || !only(k, 'p256dh', 'auth') || typeof k['p256dh'] !== 'string' || typeof k['auth'] !== 'string') return null;
  const keys = pushKeys(k['p256dh'], k['auth']); return keys && { endpoint: url.href, ...keys, lang: b['lang'] };
}
export function parseEndpoint(b: unknown): string | null { return isObject(b) && only(b, 'endpoint') && typeof b['endpoint'] === 'string' ? (pushAddress(b['endpoint'])?.href ?? null) : null; }

const BATCH = 20;
/** Sends notes to the devices of whoever asked for it. It has a timer of its own, so a push service that is down never holds up the food. */
export class PushService {
  readonly timer: Timer; readonly publicKey: string;
  readonly #pools: Pools; readonly #now: () => number; readonly #web: WebPush; readonly #log: Log;
  constructor(o: { pools: Pools; now: () => number; push: PushOptions; log: Log }) {
    this.#pools = o.pools; this.#now = o.now; this.#log = o.log; this.#web = new WebPush(o.push); // signed by the real clock, which the push service goes by
    this.publicKey = this.#web.publicKey; this.timer = new Timer({ now: o.now, log: o.log, round: () => this.round(), next: () => this.next() });
  }
  async save(who: Person, d: Device): Promise<boolean> { return withScope(this.#pools.app, who.scope, async (c) => (await c.query<{ ok: boolean }>('SELECT save_push_device($1, $2, $3, $4, $5) AS ok', [d.endpoint, d.p256dh, d.auth, d.lang, new Date(this.#now())])).rows[0]!.ok); }
  /** Row security leaves the device of anybody else alone. */
  async remove(who: Person, endpoint: string): Promise<void> { await withScope(this.#pools.app, who.scope, (c) => c.query('DELETE FROM push_devices WHERE endpoint = $1', [endpoint])); }
  /** One batch. No connection to the database is held while the push services are asked. */
  async round(): Promise<number> {
    const rows = (await this.#pools.timer.query<Device & { note: string; kind: NoteKind; device: string }>('SELECT * FROM take_push($1, $2)', [new Date(this.#now()), BATCH])).rows;
    const notes = new Map<string, typeof rows>(); for (const r of rows) notes.set(r.note, [...(notes.get(r.note) ?? []), r]);
    await Promise.all([...notes].map(async ([note, to]) => {
      const got: string[] = [], gone: string[] = [];
      await Promise.all(to.map(async (d) => {
        const { result, status } = await this.#web.send(d, JSON.stringify({ kind: d.kind, lang: d.lang }));
        if (result === 'sent') got.push(d.device); else if (result === 'gone') gone.push(d.device);
        if (result !== 'sent') this.#log('push not sent', { service: new URL(d.endpoint).hostname, result, status });
      }));
      await this.#pools.timer.query('SELECT end_push($1, $2, $3)', [note, got, gone]);
    }));
    return notes.size;
  }
  async next(): Promise<number | null> { return (await this.#pools.timer.query<{ at: Date | null }>('SELECT next_push() AS at')).rows[0]!.at?.getTime() ?? null; }
}
