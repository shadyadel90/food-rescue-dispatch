/** Opens after `threshold` failures in a row, then lets one trial through after `cooldownMs`. The caller passes the time. */
export class CircuitBreaker {
  #failures = 0;
  #openedAt: number | null = null;
  readonly threshold: number;
  readonly cooldownMs: number;
  constructor(threshold = 3, cooldownMs = 30_000) { this.threshold = threshold; this.cooldownMs = cooldownMs; }
  canTry(now: number): boolean { return this.#openedAt === null || now - this.#openedAt >= this.cooldownMs; }
  succeeded(): void { this.#failures = 0; this.#openedAt = null; }
  failed(now: number): void { this.#failures += 1; if (this.#failures >= this.threshold) this.#openedAt = now; }
  get open(): boolean { return this.#openedAt !== null; }
}
