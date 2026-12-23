/** Prices and costs are whole numbers of micro-USD (one millionth of a US dollar). No floats anywhere in the sum. */
export interface Price { inputMicroUsdPerMTok: number; outputMicroUsdPerMTok: number }
export function costMicroUsd(u: { inputTokens: number; outputTokens: number }, p: Price): number {
  const total = BigInt(u.inputTokens) * BigInt(p.inputMicroUsdPerMTok) + BigInt(u.outputTokens) * BigInt(p.outputMicroUsdPerMTok);
  return Number((total + 999_999n) / 1_000_000n); // round up, so spend is never under-reported
}

export interface QuotaLimits { maxCallsPerDay: number; maxMicroUsdPerDay: number }
export interface QuotaUsage { calls: number; microUsd: number }
export interface QuotaStore {
  limits(tenantId: string): Promise<QuotaLimits>;
  usage(tenantId: string, day: string): Promise<QuotaUsage>;
  add(tenantId: string, day: string, microUsd: number): Promise<void>;
}
export class MemoryQuotaStore implements QuotaStore {
  readonly #limits: QuotaLimits;
  readonly #used = new Map<string, QuotaUsage>();
  constructor(limits: QuotaLimits) { this.#limits = limits; }
  async limits() { return this.#limits; }
  async usage(tenantId: string, day: string) { return this.#used.get(`${tenantId}|${day}`) ?? { calls: 0, microUsd: 0 }; }
  async add(tenantId: string, day: string, microUsd: number) {
    const u = await this.usage(tenantId, day);
    this.#used.set(`${tenantId}|${day}`, { calls: u.calls + 1, microUsd: u.microUsd + microUsd });
  }
}
