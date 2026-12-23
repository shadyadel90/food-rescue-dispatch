/** Prices and costs are whole numbers of micro-USD (one millionth of a US dollar). No floats anywhere in the sum. */
export interface Price { inputMicroUsdPerMTok: number; outputMicroUsdPerMTok: number }
export function costMicroUsd(u: { inputTokens: number; outputTokens: number }, p: Price): number {
  const total = BigInt(u.inputTokens) * BigInt(p.inputMicroUsdPerMTok) + BigInt(u.outputTokens) * BigInt(p.outputMicroUsdPerMTok);
  return Number((total + 999_999n) / 1_000_000n); // round up, so spend is never under-reported
}

export interface QuotaLimits { maxCallsPerDay: number; maxMicroUsdPerDay: number }
export interface QuotaUsage { calls: number; microUsd: number }
/** `used` is what was booked before this call. `settle` replaces the worst case with the real cost. */
export interface Booking { ok: boolean; used: QuotaUsage; limits: QuotaLimits; settle(microUsd: number): Promise<void> }
export interface QuotaStore {
  usage(tenantId: string, day: string): Promise<QuotaUsage>;
  /** Books one call at its worst-case cost before it is made, so calls at the same moment cannot pass the limit together. */
  book(tenantId: string, day: string, worstCaseMicroUsd: number): Promise<Booking>;
}
export const fits = (used: QuotaUsage, limits: QuotaLimits, microUsd: number): boolean => used.calls < limits.maxCallsPerDay && used.microUsd + microUsd <= limits.maxMicroUsdPerDay;
export class MemoryQuotaStore implements QuotaStore {
  readonly #limits: QuotaLimits;
  readonly #used = new Map<string, QuotaUsage>();
  constructor(limits: QuotaLimits) { this.#limits = limits; }
  async usage(tenantId: string, day: string) { return this.#used.get(`${tenantId}|${day}`) ?? { calls: 0, microUsd: 0 }; }
  async book(tenantId: string, day: string, worst: number): Promise<Booking> {
    const key = `${tenantId}|${day}`, used = this.#used.get(key) ?? { calls: 0, microUsd: 0 }, ok = fits(used, this.#limits, worst); // no await between reading and writing
    if (ok) this.#used.set(key, { calls: used.calls + 1, microUsd: used.microUsd + worst });
    return { ok, used, limits: this.#limits, settle: async (cost) => { const now = this.#used.get(key)!; this.#used.set(key, { ...now, microUsd: now.microUsd - worst + cost }); } };
  }
}
