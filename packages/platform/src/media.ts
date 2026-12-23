import { createHash } from 'node:crypto';
import { encode } from 'blurhash';
import { routeFor } from './residency.ts';

export type Mime = 'image/jpeg' | 'image/png' | 'image/webp' | 'audio/mp4';
/** Looks only at the first 512 bytes. The file name and the claimed type are not trusted. */
export function sniff(data: Uint8Array): Mime | null {
  const h = Buffer.from(data.subarray(0, 512));
  if (h.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg';
  if (h.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return 'image/png';
  if (h.toString('latin1', 0, 4) === 'RIFF' && h.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  if (h.toString('latin1', 4, 8) === 'ftyp' && ['M4A ', 'mp42', 'isom'].includes(h.toString('latin1', 8, 12))) return 'audio/mp4';
  return null;
}
export interface MediaStore { put(bucket: string, key: string, data: Uint8Array): Promise<void>; move(from: string, to: string, key: string): Promise<void>; remove(bucket: string, key: string): Promise<void> }
export interface MediaRecord { sha256: string; key: string; bucket: string; mime: Mime | null; bytes: number; state: 'CLEAN' | 'REJECTED'; duplicate: boolean; deleteAfter: string }

/** Every upload lands in quarantine. It moves to the clean bucket of its region only after the checks pass. */
export class Quarantine {
  readonly #store: MediaStore; readonly #o: { retentionDays: number; maxBytes: number }; readonly #now: () => number; readonly #seen = new Map<string, MediaRecord>();
  constructor(store: MediaStore, o: { retentionDays: number; maxBytes: number }, now: () => number = Date.now) { this.#store = store; this.#o = o; this.#now = now; }
  async receive(s: { tenantId: string; regionId: string; countryCode: string }, data: Uint8Array, claimed: string): Promise<MediaRecord> {
    if (data.length > this.#o.maxBytes) throw new Error('The file is too large');
    const route = routeFor(s.countryCode), sha256 = createHash('sha256').update(data).digest('hex');
    const key = `${s.tenantId}/${s.regionId}/${sha256}`; // the same photo is stored once for a tenant, and never shared across tenants
    const known = this.#seen.get(key);
    if (known) return { ...known, duplicate: true };
    await this.#store.put(route.quarantineBucket, key, data);
    const mime = sniff(data), base = { sha256, key, mime, bytes: data.length, duplicate: false, deleteAfter: new Date(this.#now() + this.#o.retentionDays * 86_400_000).toISOString().slice(0, 10) };
    if (mime === null || mime !== claimed) { await this.#store.remove(route.quarantineBucket, key); return { ...base, bucket: route.quarantineBucket, state: 'REJECTED' }; }
    await this.#store.move(route.quarantineBucket, route.cleanBucket, key);
    const record: MediaRecord = { ...base, bucket: route.cleanBucket, state: 'CLEAN' };
    this.#seen.set(key, record);
    return record;
  }
}
export const blurhashFor = (rgba: Uint8ClampedArray, width: number, height: number): string => encode(rgba, width, height, 4, 3);
/** Mono, 16 kHz, even loudness, tags removed, and the index first so playback can start before the download ends. */
export const voiceNormalizeArgs = (input: string, output: string): string[] => ['-v', 'error', '-y', '-i', input, '-vn', '-map_metadata', '-1', '-ac', '1', '-ar', '16000', '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11', '-ar', '16000', '-c:a', 'aac', '-b:a', '48k', '-movflags', '+faststart', '-f', 'ipod', output];
