import { hash, verify } from '@node-rs/argon2';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { isE164 } from '@frd/domain';

export class BusyError extends Error { constructor() { super('Too many sign-ins at once, try again shortly'); this.name = 'BusyError'; } }

/** Argon2id is slow on purpose. A small lane keeps a burst of sign-ins from starving every other request. */
export class PasswordHasher {
  #running = 0; readonly #waiting: (() => void)[] = []; readonly #max: number; readonly #queue: number;
  constructor(o: { concurrent?: number; queued?: number } = {}) { this.#max = o.concurrent ?? 2; this.#queue = o.queued ?? 20; }
  hash(password: string): Promise<string> { return this.#lane(() => hash(password, { algorithm: 2, memoryCost: 19_456, timeCost: 2, parallelism: 1 })); }
  verify(stored: string, password: string): Promise<boolean> { return this.#lane(() => verify(stored, password).catch(() => false)); }
  async #lane<T>(work: () => Promise<T>): Promise<T> {
    if (this.#running >= this.#max) {
      if (this.#waiting.length >= this.#queue) throw new BusyError();
      await new Promise<void>((go) => this.#waiting.push(go));
    } else this.#running += 1;
    try { return await work(); } finally { const next = this.#waiting.shift(); if (next) next(); else this.#running -= 1; }
  }
}

export interface OtpLimits { perPhone: number; perAddress: number; perRange: number; perCountryMicroUsd: number; windowMs: number; /** Dial code to price of one message, in micro-USD. */ allowedCountries: Record<string, number> }
export type OtpAnswer = { ok: true } | { ok: false; reason: 'not_e164' | 'country_not_served' | 'phone_limit' | 'address_limit' | 'range_limit' | 'country_spend' };
/** Fraud on text-message codes hides behind many numbers in one range, so limits stack: number, address, range, country spend. */
export class OtpShield {
  readonly #l: OtpLimits; readonly #now: () => number; readonly #hits = new Map<string, { from: number; n: number }>();
  constructor(l: OtpLimits, now: () => number = Date.now) { this.#l = l; this.#now = now; }
  check(phone: string, address: string): OtpAnswer {
    if (!isE164(phone)) return { ok: false, reason: 'not_e164' };
    const dial = Object.keys(this.#l.allowedCountries).sort((a, b) => b.length - a.length).find((d) => phone.startsWith(d));
    if (!dial) return { ok: false, reason: 'country_not_served' };
    const price = this.#l.allowedCountries[dial]!;
    const rules = [[`p:${phone}`, 1, this.#l.perPhone, 'phone_limit'], [`a:${address}`, 1, this.#l.perAddress, 'address_limit'], [`r:${phone.slice(0, -4)}`, 1, this.#l.perRange, 'range_limit'], [`c:${dial}`, price, this.#l.perCountryMicroUsd, 'country_spend']] as const;
    for (const [k, add, max, reason] of rules) if (this.#count(k) + add > max) return { ok: false, reason };
    for (const [k, add] of rules) { const h = this.#hits.get(k); if (h && this.#count(k) > 0) h.n += add; else this.#hits.set(k, { from: this.#now(), n: add }); }
    return { ok: true };
  }
  #count(k: string): number { const h = this.#hits.get(k); return h && this.#now() - h.from < this.#l.windowMs ? h.n : 0; }
}

const mac = (secret: string, text: string) => createHmac('sha256', secret).update(text).digest('base64url');
const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };
const checkSecret = (s: string) => { if (s.length < 32) throw new Error('The secret must have at least 32 characters'); return s; };

export class TokenSigner {
  readonly #secret: string; readonly #now: () => number;
  constructor(secret: string, now: () => number = Date.now) { this.#secret = checkSecret(secret); this.#now = now; }
  sign(claims: Record<string, string>, seconds: number): string { const b = Buffer.from(JSON.stringify({ ...claims, exp: this.#now() + seconds * 1000 })).toString('base64url'); return `${b}.${mac(this.#secret, `session:${b}`)}`; }
  verify(token: string): Record<string, string> | null {
    const [b, m, extra] = token.split('.');
    if (!b || !m || extra !== undefined || !same(m, mac(this.#secret, `session:${b}`))) return null;
    const { exp, ...claims } = JSON.parse(Buffer.from(b, 'base64url').toString()) as Record<string, string> & { exp: number };
    return exp > this.#now() ? (claims as Record<string, string>) : null;
  }
}

/** The donor reads out four digits at the door. Only a keyed hash is stored, tied to the offer and to this claim. */
export class HandoverCodes {
  readonly #secret: string;
  constructor(secret: string) { this.#secret = checkSecret(secret); }
  issue(offerId: string): { code: string; hash: string } { const nonce = randomBytes(12).toString('base64url'); const code = this.#code(offerId, nonce); return { code, hash: `${nonce}.${mac(this.#secret, `hash:${offerId}:${nonce}:${code}`)}` }; }
  verify(offerId: string, code: string, stored: string): boolean { const nonce = stored.split('.')[0]!; return /^\d{4}$/.test(code) && same(stored, `${nonce}.${mac(this.#secret, `hash:${offerId}:${nonce}:${code}`)}`); }
  /** For the donor's own screen. */
  reveal(offerId: string, stored: string): string { return this.#code(offerId, stored.split('.')[0]!); }
  #code(offerId: string, nonce: string): string { return String(createHmac('sha256', this.#secret).update(`code:${offerId}:${nonce}`).digest().readUInt32BE(0) % 10_000).padStart(4, '0'); }
}
