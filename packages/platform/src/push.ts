import { createCipheriv, createECDH, createPrivateKey, ECDH, hkdfSync, randomBytes, sign, type KeyObject } from 'node:crypto';

/** Web push without a library: the address rules, the encryption of RFC 8291 and 8188, and the signature of RFC 8292. */
const CURVE = 'prime256v1', b64 = (b: Buffer | string) => Buffer.from(b).toString('base64url');
export interface PushTarget { endpoint: string; p256dh: Buffer; auth: Buffer }
/** `gone`: the push service no longer knows this device. */
export type PushResult = 'sent' | 'gone' | 'failed';
export interface PushOptions { /** The private key, 32 bytes in base64url. The public one follows from it. */ key: string; /** Who runs this, for the push service: a mailto: or https: address. */ contact: string; /** How long a push service may take. */ waitMs?: number; /** For tests, which send nothing out. The address was checked before it gets here. */ reach?: (url: URL, init: RequestInit) => Promise<Response> }

const HOSTS = ['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com'], UNDER = ['.notify.windows.com', '.push.apple.com'];
/** The address came from a browser, so it is anybody's word. Only the known push services are ever called. */
export function pushAddress(s: string): URL | null {
  if (s.length > 1000 || !URL.canParse(s)) return null;
  const u = new URL(s);
  return u.protocol === 'https:' && u.port === '' && u.username === '' && u.password === '' && u.hash === '' && u.href.length <= 1000 && (HOSTS.includes(u.hostname) || UNDER.some((x) => u.hostname.endsWith(x) && u.hostname.length > x.length)) ? u : null;
}
/** The two keys of a browser. A point that is not on the curve is refused. */
export function pushKeys(p256dh: string, auth: string): Omit<PushTarget, 'endpoint'> | null {
  if (!/^[\w-]{87}=?$/.test(p256dh) || !/^[\w-]{22}(?:==)?$/.test(auth)) return null;
  const point = Buffer.from(p256dh, 'base64url'), secret = Buffer.from(auth, 'base64url');
  try { ECDH.convertKey(point, CURVE); } catch { return null; }
  return point.length === 65 && point[0] === 4 && secret.length === 16 ? { p256dh: point, auth: secret } : null;
}
/** One record of aes128gcm. `size` fills it up, so its length does not tell what it says. `fixed` is for the published example only. */
export function encryptPush(text: string, to: Omit<PushTarget, 'endpoint'>, size = 0, fixed?: { salt: Buffer; key: Buffer }): Buffer {
  const own = createECDH(CURVE); if (fixed) own.setPrivateKey(fixed.key); else own.generateKeys();
  const salt = fixed?.salt ?? randomBytes(16), mine = own.getPublicKey(), derive = (key: Buffer, s: Buffer, info: Buffer | string, n: number) => Buffer.from(hkdfSync('sha256', key, s, info, n));
  const ikm = derive(own.computeSecret(to.p256dh), to.auth, Buffer.concat([Buffer.from('WebPush: info\0'), to.p256dh, mine]), 32);
  const c = createCipheriv('aes-128-gcm', derive(ikm, salt, 'Content-Encoding: aes128gcm\0', 16), derive(ikm, salt, 'Content-Encoding: nonce\0', 12));
  const plain = Buffer.from(text), head = Buffer.alloc(5); head.writeUInt32BE(4096); head[4] = mine.length;
  if (plain.length > 3000) throw new Error('too long for one push');
  const body = Buffer.concat([plain, Buffer.from([2]), Buffer.alloc(Math.max(0, size - plain.length))]);
  return Buffer.concat([salt, head, mine, c.update(body), c.final(), c.getAuthTag()]);
}

export class WebPush {
  /** What the browser needs to subscribe. */
  readonly publicKey: string;
  readonly #key: KeyObject; readonly #contact: string; readonly #now: () => number; readonly #wait: number; readonly #reach: NonNullable<PushOptions['reach']>;
  constructor(o: PushOptions, now: () => number = Date.now) {
    const d = Buffer.from(o.key, 'base64url'), pair = createECDH(CURVE);
    if (d.length !== 32) throw new Error('FRD_PUSH_KEY is not a push key');
    if (!/^(?:mailto:[^\s@]+@[^\s@]+|https:\/\/\S+)$/.test(o.contact)) throw new Error('FRD_PUSH_CONTACT has to start with mailto: or https://');
    pair.setPrivateKey(d); const pub = pair.getPublicKey(); this.publicKey = b64(pub);
    this.#key = createPrivateKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', d: b64(d), x: b64(pub.subarray(1, 33)), y: b64(pub.subarray(33)) } });
    this.#contact = o.contact; this.#now = now; this.#wait = o.waitMs ?? 5000; this.#reach = o.reach ?? fetch;
  }
  authorization(to: URL): string {
    const part = (x: object) => b64(JSON.stringify(x)), text = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: to.origin, exp: Math.floor(this.#now() / 1000) + 12 * 3600, sub: this.#contact })}`;
    return `vapid t=${text}.${b64(sign('sha256', Buffer.from(text), { key: this.#key, dsaEncoding: 'ieee-p1363' }))}, k=${this.publicKey}`;
  }
  /** Never throws. The answer is judged by its status alone and its body is never read. */
  async send(to: PushTarget, text: string): Promise<{ result: PushResult; status: number | null }> {
    const url = pushAddress(to.endpoint); if (!url) return { result: 'gone', status: null };
    try {
      const r = await this.#reach(url, { method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(this.#wait), body: new Uint8Array(encryptPush(text, to, 100)),
        headers: { authorization: this.authorization(url), 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: '14400', urgency: 'high' } });
      void r.body?.cancel().catch(() => {});
      return { result: r.status >= 200 && r.status < 300 ? 'sent' : r.status === 404 || r.status === 410 ? 'gone' : 'failed', status: r.status };
    } catch { return { result: 'failed', status: null }; }
  }
}
/** Off unless both are set. One without the other is a mistake, and says so at the start. */
export function pushFromEnv(env: Record<string, string | undefined>): PushOptions | undefined {
  const key = env['FRD_PUSH_KEY'], contact = env['FRD_PUSH_CONTACT'];
  if (!key && !contact) return undefined;
  if (!key || !contact) throw new Error('Set both FRD_PUSH_KEY and FRD_PUSH_CONTACT, or neither');
  return { key, contact };
}
