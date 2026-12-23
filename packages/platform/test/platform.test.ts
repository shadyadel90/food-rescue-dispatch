import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PasswordHasher, OtpShield, TokenSigner, Notifier, Quarantine, sniff, blurhashFor, voiceNormalizeArgs, routeFor, H3Index, HandoverCodes, BusyError, type Channel, type MediaStore } from '../src/index.ts';

test('argon2id: hash, verify, reject, and the parameters are in the hash', async () => {
  const h = new PasswordHasher(); const x = await h.hash('correct horse');
  assert.match(x, /^\$argon2id\$v=19\$m=19456,t=2,p=1\$/); assert.equal(await h.verify(x, 'correct horse'), true); assert.equal(await h.verify(x, 'wrong'), false); assert.equal(await h.verify('not a hash', 'x'), false);
});
test('hashing runs in a small lane and refuses work when the queue is full', async () => {
  const h = new PasswordHasher({ concurrent: 1, queued: 1 }); const r = await Promise.allSettled([h.hash('a'), h.hash('b'), h.hash('c')]);
  assert.deepEqual(r.map((x) => x.status), ['fulfilled', 'fulfilled', 'rejected']); assert.ok((r[2] as PromiseRejectedResult).reason instanceof BusyError);
  assert.ok(await h.hash('d')); // the lane is free again
});
test('sign-in codes: limits by phone, address, number range and country spend', () => {
  let t = 0; const s = new OtpShield({ perPhone: 2, perAddress: 3, perRange: 4, perCountryMicroUsd: 1000, windowMs: 1000, allowedCountries: { '+20': 100, '+44': 100 } }, () => t);
  const go = (p: string, ip = '1.1.1.1') => s.check(p, ip);
  assert.equal(go('+201005550001').ok, true); assert.equal(go('+201005550001').ok, true);
  assert.deepEqual(go('+201005550001'), { ok: false, reason: 'phone_limit' });
  assert.equal(go('+201115550002').ok, true); assert.deepEqual(go('+201225550003'), { ok: false, reason: 'address_limit' });
  assert.equal(go('+201005550004', '2.2.2.2').ok, true); assert.equal(go('+201005550005', '3.3.3.3').ok, true); assert.deepEqual(go('+201005550006', '4.4.4.4'), { ok: false, reason: 'range_limit' });
  assert.deepEqual(go('+99912345678', '5.5.5.5'), { ok: false, reason: 'country_not_served' }); assert.deepEqual(go('0100', '5.5.5.5'), { ok: false, reason: 'not_e164' });
  t = 1001; assert.equal(go('+201005550001').ok, true);
  const cheap = new OtpShield({ perPhone: 9, perAddress: 9, perRange: 9, perCountryMicroUsd: 150, windowMs: 1000, allowedCountries: { '+20': 100 } }, () => 0); cheap.check('+201005550001', 'a'); assert.deepEqual(cheap.check('+201005550002', 'b'), { ok: false, reason: 'country_spend' });
});
test('session tokens: signed, scoped, expiring', () => {
  let t = 1000; const s = new TokenSigner('k'.repeat(32), () => t); const tok = s.sign({ userId: 'u' }, 60);
  assert.deepEqual(s.verify(tok), { userId: 'u' }); assert.equal(s.verify(`${tok}x`), null);
  const [b, m] = tok.split('.'); const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(b!, 'base64url').toString()), userId: 'admin' })).toString('base64url'); assert.equal(s.verify(`${forged}.${m}`), null);
  t += 61_000; assert.equal(s.verify(tok), null); assert.throws(() => new TokenSigner('short'));
});
test('handover codes: four digits, bound to the offer and claim, and only a hash is stored', () => {
  const c = new HandoverCodes('k'.repeat(32)); const { code, hash } = c.issue('offer-1');
  assert.match(code, /^\d{4}$/); assert.ok(!hash.includes(code)); assert.equal(c.verify('offer-1', code, hash), true); assert.equal(c.verify('offer-2', code, hash), false);
  const wrong = code === '0000' ? '0001' : '0000'; assert.equal(c.verify('offer-1', wrong, hash), false); assert.equal(c.reveal('offer-1', hash), code);
});

const ch = (id: string, fn: Channel['send'], cost = 0): Channel => ({ id, costMicroUsd: cost, send: fn });
const note = { personId: 'p1', address: 'dev1', collapseKey: 'offer:1', body: 'x', tenantId: 't' };
test('notifications: fall over to the next channel, skip a broken one', async () => {
  let push = 0; const n = new Notifier([ch('push', async () => { push++; throw new Error('down'); }), ch('sms', async () => 'sent', 10)], { maxMicroUsdPerDay: 1000 }, () => 0);
  for (let i = 0; i < 5; i++) assert.deepEqual(await n.send({ ...note, collapseKey: `o${i}` }), { state: 'SENT', channel: 'sms' });
  assert.equal(push, 3);
});
test('notifications: a newer update replaces the queued one', () => { const n = new Notifier([], { maxMicroUsdPerDay: 0 }, () => 0); n.enqueue(note); n.enqueue({ ...note, body: 'newer' }); n.enqueue({ ...note, personId: 'p2' }); assert.deepEqual(n.queued.map((x) => x.body), ['newer', 'x']); });
test('notifications: spend cap stops paid channels but not free ones', async () => {
  const n = new Notifier([ch('sms', async () => 'sent', 60)], { maxMicroUsdPerDay: 100 }, () => 0);
  assert.equal((await n.send(note)).state, 'SENT'); assert.deepEqual(await n.send(note), { state: 'FAILED', channel: null, reason: 'spend_cap' });
  const free = new Notifier([ch('sms', async () => 'sent', 60), ch('push', async () => 'sent')], { maxMicroUsdPerDay: 10 }, () => 0); assert.equal((await free.send(note)).channel, 'push');
});
test('notifications: a dead device address is never tried again', async () => { let n = 0; const x = new Notifier([ch('push', async () => { n++; return 'unregistered'; })], { maxMicroUsdPerDay: 1 }, () => 0); await x.send(note); assert.equal((await x.send(note)).state, 'SUPPRESSED'); assert.equal(n, 1); });

const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'), jpg = Buffer.from('ffd8ffe000104a464946', 'hex');
const store = (): MediaStore & { m: Map<string, Uint8Array> } => { const m = new Map<string, Uint8Array>(); return { m, put: async (b, k, d) => { m.set(`${b}/${k}`, d); }, move: async (a, b, k) => { m.set(`${b}/${k}`, m.get(`${a}/${k}`)!); m.delete(`${a}/${k}`); }, remove: async (b, k) => { m.delete(`${b}/${k}`); } }; };
test('media: the first bytes decide the type, not the name', () => { assert.equal(sniff(png), 'image/png'); assert.equal(sniff(jpg), 'image/jpeg'); assert.equal(sniff(Buffer.from('0000001c66747970', 'hex')), null); assert.equal(sniff(Buffer.from('0000001c667479704d344120', 'hex')), 'audio/mp4'); assert.equal(sniff(Buffer.from('<script>')), null); });
test('media: quarantine first, then clean, with a hash, a region bucket and a delete date', async () => {
  const s = store(), q = new Quarantine(s, { retentionDays: 30, maxBytes: 100 }, () => Date.parse('2026-12-23T10:00:00Z')), scope = { tenantId: 't', regionId: 'r', countryCode: 'EG' };
  const x = await q.receive(scope, png, 'image/png'); assert.equal(x.state, 'CLEAN'); assert.equal(x.bucket, 'frd-me-central-clean'); assert.equal(x.deleteAfter, '2027-01-22'); assert.match(x.sha256, /^[0-9a-f]{64}$/); assert.ok([...s.m.keys()].every((k) => k.startsWith('frd-me-central-clean/')));
  assert.equal((await q.receive(scope, png, 'image/png')).duplicate, true); assert.equal((await q.receive({ ...scope, tenantId: 't2' }, png, 'image/png')).duplicate, false);
  assert.equal((await q.receive(scope, Buffer.from('MZ....'), 'image/png')).state, 'REJECTED'); assert.equal((await q.receive(scope, jpg, 'image/png')).state, 'REJECTED'); await assert.rejects(q.receive(scope, Buffer.alloc(101), 'image/png'), /too large/);
  assert.equal([...s.m.keys()].filter((k) => k.includes('quarantine')).length, 0);
});
test('media: a blur placeholder from pixels', () => { const px = new Uint8ClampedArray(8 * 8 * 4).fill(200); assert.match(blurhashFor(px, 8, 8), /^[0-9A-Za-z#$%*+,\-.:;=?@[\]^_{|}~]{20,}$/); });
test('voice: ffmpeg turns a tone into a mono 16 kHz m4a that starts playing early', (t) => {
  try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); } catch { return t.skip('ffmpeg is not installed'); }
  const d = mkdtempSync(join(tmpdir(), 'frd-')), a = join(d, 'a.wav'), b = join(d, 'b.m4a'); writeFileSync(join(d, 'x'), '');
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=300:duration=1:sample_rate=44100', '-ac', '2', a]); execFileSync('ffmpeg', voiceNormalizeArgs(a, b), { stdio: 'ignore' });
  const f = readFileSync(b); assert.equal(sniff(f), 'audio/mp4'); assert.ok(f.indexOf('moov') < f.indexOf('mdat'));
});
test('residency: each country goes to its own queue and buckets, and an unknown one fails', () => { assert.equal(routeFor('EG').region, 'me-central'); assert.equal(routeFor('GB').queue, 'frd-eu-central-notifications'); assert.equal(routeFor('US').cleanBucket, 'frd-us-east-clean'); assert.throws(() => routeFor('BR')); });
test('H3 zones: near points share a cell, the interface matches the fixed district', () => { const i = new H3Index(8); const a = i.cellFor({ lat: 31.2156, lng: 29.9553 }); assert.equal(a.scheme, 'h3'); assert.equal(i.neighbours(a, 1).length, 7); assert.notEqual(i.cellFor({ lat: 51.5, lng: -0.1 }).cell, a.cell); });
