import type { Log } from '@frd/platform';

export interface Work { /** Does everything that is due. */ round(): Promise<number>; /** When something is due next, by the same clock. */ next(): Promise<number | null>; now: () => number; log?: Log }
/** Never longer than this, for what no save announces: readings and notes that are 30 days old. */
export const LONGEST = 6 * 3_600_000;
const AGAIN = 30_000, SLOWEST = 15 * 60_000;

/** Sleeps until something is due and asks the database nothing meanwhile, so that a free one can sleep too. */
export class Timer {
  readonly #w: Work; #set: NodeJS.Timeout | undefined; #at = Infinity; #heard = Infinity; #running: Promise<void> | null = null; #on = false; #failed = 0;
  constructor(w: Work) { this.#w = w; }
  /** A full round first, for whatever fell due while nobody was here. */
  start(): Promise<void> { this.#on = true; return this.#go(); }
  /** A save made something due then. A time that comes during a round is kept until the round has set its own. */
  hear(at: number): void {
    if (!this.#on) return;
    if (this.#running) this.#heard = Math.min(this.#heard, at); else if (at < this.#at) this.#arm(at);
  }
  async stop(): Promise<void> { this.#on = false; clearTimeout(this.#set); await this.#running; }

  #arm(at: number): void {
    clearTimeout(this.#set);
    const now = this.#w.now(), wait = Math.min(Math.max(at - now, 0), LONGEST);
    this.#at = now + wait; this.#set = setTimeout(() => { void this.#go(); }, wait);
  }
  #go(): Promise<void> { return (this.#running ??= this.#round().finally(() => { this.#running = null; })); }
  async #round(): Promise<void> {
    clearTimeout(this.#set); this.#heard = Infinity;
    let next: number;
    try {
      const moved = await this.#w.round(); next = (await this.#w.next()) ?? Infinity; this.#failed = 0;
      if (moved > 0) this.#w.log?.('timer', { moved });
      else if (next <= this.#w.now()) next = this.#w.now() + AGAIN; // due, and it did not move: not again at once
    } catch (error) { this.#w.log?.('timer failed', { error }); next = this.#w.now() + Math.min(AGAIN * 2 ** this.#failed++, SLOWEST); }
    if (this.#on) this.#arm(Math.min(next, this.#heard));
  }
}
