import { CircuitBreaker } from '@frd/domain';

export interface Note { tenantId: string; personId: string; address: string; /** A newer note with the same key replaces the older one. */ collapseKey: string; body: string }
export interface Channel { readonly id: string; readonly costMicroUsd: number; send(n: Note): Promise<'sent' | 'unregistered'> }
export type SendResult = { state: 'SENT'; channel: string } | { state: 'SUPPRESSED' | 'FAILED'; channel: null; reason: 'address_dead' | 'spend_cap' | 'all_failed' };

/** No real provider is wired in. The channels are an interface, and the tests use fakes. */
export class Notifier {
  readonly #channels: readonly Channel[]; readonly #cap: number; readonly #now: () => number;
  readonly #breakers: Map<string, CircuitBreaker>; readonly #dead = new Set<string>(); readonly #spent = new Map<string, number>(); readonly #queue = new Map<string, Note>();
  constructor(channels: readonly Channel[], o: { maxMicroUsdPerDay: number }, now: () => number = Date.now) { this.#channels = channels; this.#cap = o.maxMicroUsdPerDay; this.#now = now; this.#breakers = new Map(channels.map((c) => [c.id, new CircuitBreaker()])); }
  enqueue(n: Note): void { this.#queue.set(`${n.tenantId}|${n.personId}|${n.collapseKey}`, n); }
  get queued(): Note[] { return [...this.#queue.values()]; }
  async flush(): Promise<SendResult[]> { const all = this.queued; this.#queue.clear(); return Promise.all(all.map((n) => this.send(n))); }
  async send(n: Note): Promise<SendResult> {
    const day = `${n.tenantId}|${new Date(this.#now()).toISOString().slice(0, 10)}`;
    let dead = 0, capped = 0;
    for (const c of this.#channels) {
      const key = `${c.id}|${n.address}`, b = this.#breakers.get(c.id)!, spent = this.#spent.get(day) ?? 0;
      if (this.#dead.has(key)) { dead++; continue; }
      if (c.costMicroUsd > 0 && spent + c.costMicroUsd > this.#cap) { capped++; continue; }
      if (!b.canTry(this.#now())) continue;
      this.#spent.set(day, spent + c.costMicroUsd); // booked before sending, so parallel sends cannot pass the cap
      try {
        const r = await c.send(n); b.succeeded();
        if (r === 'sent') return { state: 'SENT', channel: c.id };
        this.#dead.add(key); dead++;
      } catch { b.failed(this.#now()); }
    }
    if (dead > 0 && dead === this.#channels.length) return { state: 'SUPPRESSED', channel: null, reason: 'address_dead' };
    return { state: 'FAILED', channel: null, reason: capped > 0 ? 'spend_cap' : 'all_failed' };
  }
}
