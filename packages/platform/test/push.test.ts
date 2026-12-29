import test from 'node:test';
import assert from 'node:assert/strict';
import { createDecipheriv, createECDH, createPublicKey, hkdfSync, randomBytes, verify } from 'node:crypto';
import { encryptPush, pushAddress, pushFromEnv, pushKeys, WebPush } from '../src/push.ts';

const raw = (s: string) => Buffer.from(s, 'base64url'), key = createECDH('prime256v1'); key.generateKeys();
const KEY = Buffer.concat([Buffer.alloc(32), key.getPrivateKey()]).subarray(-32).toString('base64url'), contact = 'https://stillwarm.example';
/** What a browser does with it. */
function open(sealed: Buffer, own: ReturnType<typeof createECDH>, auth: Buffer): { text: string; length: number } {
  const salt = sealed.subarray(0, 16), n = sealed[20]!, theirs = sealed.subarray(21, 21 + n), rest = sealed.subarray(21 + n), d = (k: Buffer, s: Buffer, i: Buffer | string, l: number) => Buffer.from(hkdfSync('sha256', k, s, i, l));
  const ikm = d(own.computeSecret(theirs), auth, Buffer.concat([Buffer.from('WebPush: info\0'), own.getPublicKey(), theirs]), 32), c = createDecipheriv('aes-128-gcm', d(ikm, salt, 'Content-Encoding: aes128gcm\0', 16), d(ikm, salt, 'Content-Encoding: nonce\0', 12));
  c.setAuthTag(rest.subarray(-16)); const plain = Buffer.concat([c.update(rest.subarray(0, -16)), c.final()]); return { text: plain.subarray(0, plain.lastIndexOf(2)).toString(), length: sealed.length };
}

test('the encryption gives the published example of RFC 8291, byte for byte', () => {
  const to = pushKeys('BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', 'BTBZMqHH6r4Tts7J_aSIgg')!;
  assert.equal(encryptPush('When I grow up, I want to be a watermelon', to, 0, { salt: raw('DGv6ra1nlYgDCS1FRnbzlw'), key: raw('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw') }).toString('base64url'),
    'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
});
test('a browser reads what was sent, the length says nothing, and no two are alike', () => {
  const own = createECDH('prime256v1'), auth = randomBytes(16); own.generateKeys(); const to = { p256dh: own.getPublicKey(), auth };
  const a = encryptPush('{"kind":"run","lang":"en"}', to, 100), b = encryptPush('{"kind":"handover","lang":"ar"}', to, 100);
  assert.equal(open(a, own, auth).text, '{"kind":"run","lang":"en"}'); assert.equal(open(b, own, auth).text, '{"kind":"handover","lang":"ar"}'); assert.equal(a.length, b.length); assert.notDeepEqual(encryptPush('x', to), encryptPush('x', to));
  assert.throws(() => open(a, own, randomBytes(16)));
});
test('the signature names the push service and the contact, ends within a day, and fits the public key', () => {
  const T = Date.parse('2026-12-29T10:00:00Z'), p = new WebPush({ key: KEY, contact }, () => T), [, t, k] = /^vapid t=(\S+), k=(\S+)$/.exec(p.authorization(new URL('https://fcm.googleapis.com/fcm/send/abc')))!, [h, c, s] = t!.split('.');
  assert.equal(k, p.publicKey); assert.equal(k, key.getPublicKey('base64url')); assert.deepEqual(JSON.parse(raw(h!).toString()), { typ: 'JWT', alg: 'ES256' }); assert.deepEqual(JSON.parse(raw(c!).toString()), { aud: 'https://fcm.googleapis.com', exp: T / 1000 + 12 * 3600, sub: contact });
  const pub = raw(k!), pk = createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: pub.subarray(1, 33).toString('base64url'), y: pub.subarray(33).toString('base64url') } }); assert.ok(verify('sha256', Buffer.from(`${h}.${c}`), { key: pk, dsaEncoding: 'ieee-p1363' }, raw(s!)));
});
test('only the known push services are an address', () => {
  for (const ok of ['https://fcm.googleapis.com/fcm/send/a', 'https://updates.push.services.mozilla.com/wpush/v2/a', 'https://db5p.notify.windows.com/w/?token=a', 'https://web.push.apple.com/a', 'https://api.push.apple.com/a']) assert.ok(pushAddress(ok), ok);
  for (const no of ['http://fcm.googleapis.com/a', 'https://127.0.0.1/a', 'https://localhost/a', 'https://169.254.169.254/latest', 'https://fcm.googleapis.com.evil.example/a', 'https://evilnotify.windows.com/a', 'https://notify.windows.com/a', 'https://.push.apple.com/a', 'https://evil.example/#fcm.googleapis.com', 'https://fcm.googleapis.com@evil.example/a', 'https://me:x@fcm.googleapis.com/a', 'https://fcm.googleapis.com:8443/a', 'https://fcm.googleapis.com./a', 'file:///etc/passwd', '', `https://fcm.googleapis.com/${'a'.repeat(1000)}`]) assert.equal(pushAddress(no), null, no);
});
test('keys of the wrong size or off the curve are refused', () => {
  const auth = 'BTBZMqHH6r4Tts7J_aSIgg', good = key.getPublicKey('base64url'), off = Buffer.from(key.getPublicKey()); off[40]! ^= 1;
  assert.ok(pushKeys(good, auth)); for (const [p, a] of [[off.toString('base64url'), auth], [good, 'short'], [key.getPublicKey('base64url', 'compressed'), auth], ['', ''], [good, `${auth}${auth}`]] as const) assert.equal(pushKeys(p, a), null);
});
test('sending checks the address again, follows no redirect, judges by the status and never throws', async () => {
  const calls: { url: string; init: RequestInit }[] = []; let answer: () => Response | Promise<Response> = () => new Response(null, { status: 201 });
  const p = new WebPush({ key: KEY, contact, waitMs: 50, reach: async (url, init) => { calls.push({ url: url.href, init }); return answer(); } }), to = { endpoint: 'https://fcm.googleapis.com/fcm/send/a', p256dh: key.getPublicKey(), auth: randomBytes(16) };
  assert.equal((await p.send({ ...to, endpoint: 'https://127.0.0.1/a' }, 'x')).result, 'gone'); assert.equal(calls.length, 0);
  assert.equal((await p.send(to, 'x')).result, 'sent'); assert.equal(calls[0]!.init.redirect, 'manual'); assert.ok(calls[0]!.init.signal);
  for (const [status, result] of [[404, 'gone'], [410, 'gone'], [307, 'failed'], [403, 'failed'], [429, 'failed'], [503, 'failed']] as const) { answer = () => new Response(null, { status }); assert.deepEqual(await p.send(to, 'x'), { result, status }); }
  answer = () => { throw new Error('no network'); }; assert.equal((await p.send(to, 'x')).result, 'failed');
});
test('push is off without its keys, and half of them is a mistake', () => {
  assert.equal(pushFromEnv({}), undefined); assert.equal(pushFromEnv({ FRD_PUSH_KEY: '', FRD_PUSH_CONTACT: '' }), undefined); assert.throws(() => pushFromEnv({ FRD_PUSH_KEY: KEY }), /both/); assert.throws(() => pushFromEnv({ FRD_PUSH_CONTACT: contact }), /both/);
  assert.deepEqual(pushFromEnv({ FRD_PUSH_KEY: KEY, FRD_PUSH_CONTACT: contact }), { key: KEY, contact }); assert.throws(() => new WebPush({ key: 'abc', contact }), /FRD_PUSH_KEY/); assert.throws(() => new WebPush({ key: KEY, contact: 'me' }), /FRD_PUSH_CONTACT/);
});
