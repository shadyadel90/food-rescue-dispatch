import type { Extraction } from '@frd/domain';
import { normalize } from './text.ts';
import type { ExtractionInput, Scope } from './types.ts';

/** The tenant, region, country and prompt version are part of the key, so an entry can never serve another tenant. */
export async function cacheKey(s: Scope, i: ExtractionInput, promptVersion: string): Promise<string> {
  const text = JSON.stringify([promptVersion, s.tenantId, s.regionId, s.countryCode, i.locale, normalize(i.message), i.photos]);
  const hash = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export interface CachedReading { extraction: Extraction; by: { provider: string; model: string; mode: 'mock' | 'live' } }
export interface ExtractionCache { get(key: string): CachedReading | undefined; set(key: string, value: CachedReading): void }
export class MemoryCache implements ExtractionCache {
  readonly #m = new Map<string, CachedReading>();
  readonly #max: number;
  constructor(max = 500) { this.#max = max; }
  get(k: string) { const v = this.#m.get(k); return v && structuredClone(v); }
  set(k: string, v: CachedReading) {
    if (this.#m.size >= this.#max) this.#m.delete(this.#m.keys().next().value!);
    this.#m.set(k, structuredClone(v));
  }
}
