import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readKey, seal, unseal } from './sealed-file.ts';

const dir = mkdtempSync(join(tmpdir(), 'frd-seal-')), key = randomBytes(32), path = (n: string) => join(dir, n);
test.after(() => rmSync(dir, { recursive: true, force: true }));
const from = async function* (b: Buffer, step = 50_000) { for (let i = 0; i < b.length; i += step) yield b.subarray(i, i + step); };
const read = async (p: string, k = key) => { const out: Buffer[] = []; for await (const b of unseal(p, k)) out.push(b); return Buffer.concat(out); };
const FRAME = 4 + 65_536 + 16, HEAD = 10 + 32;

test('what goes in comes out, at every size around a piece, and only this user may read the file', async () => {
  for (const [i, n] of [0, 1, 65_535, 65_536, 65_537, 131_072, 300_001].entries()) { const b = randomBytes(n); await seal(path(`s${i}`), key, from(b)); assert.ok((await read(path(`s${i}`))).equals(b), String(n)); }
  assert.equal(statSync(path('s1')).mode & 0o077, 0); await assert.rejects(seal(path('s1'), key, from(randomBytes(1))), /EEXIST/);
});
test('the same text is never sealed twice the same way, and cannot be read in the file', async () => {
  const text = Buffer.from('an invented name '.repeat(20)); for (const n of ['a', 'b']) await seal(path(n), key, from(text));
  const [a, b] = ['a', 'b'].map((n) => readFileSync(path(n))) as [Buffer, Buffer]; assert.ok(!a.subarray(HEAD).equals(b.subarray(HEAD))); assert.ok(!a.includes('invented'));
});
test('a wrong key, a cut, a changed byte, another order and an addition are each refused', async () => {
  const text = randomBytes(200_000); await seal(path('whole'), key, from(text)); const whole = readFileSync(path('whole')); // four frames
  const frame = (i: number) => whole.subarray(HEAD + i * FRAME, HEAD + (i + 1) * FRAME), bad = async (b: Buffer, why: RegExp) => { writeFileSync(path('bad'), b); await assert.rejects(read(path('bad')), why); };
  await assert.rejects(read(path('whole'), randomBytes(32)), /key is wrong/);
  for (const n of [0, 5, HEAD, HEAD + FRAME, HEAD + 3 * FRAME, HEAD + FRAME + 100, whole.length - 1]) await bad(whole.subarray(0, n), /cut short/); // also exactly between two frames
  for (const n of [0, 20, HEAD, HEAD + 10, HEAD + FRAME + 9, HEAD + 2 * FRAME - 1, whole.length - 1]) { const b = Buffer.from(whole); b[n]! ^= 1; await bad(b, /changed|not a backup|cut short/); }
  await bad(Buffer.concat([whole.subarray(0, HEAD), frame(1), frame(0), frame(2), frame(3)]), /changed/);
  await bad(Buffer.concat([whole.subarray(0, HEAD), frame(0), frame(2), frame(3)]), /changed/);
  await bad(Buffer.concat([whole, Buffer.from([0])]), /added/);
});
test('a key of the wrong form is refused without showing it', () => {
  for (const k of [undefined, '', 'short-secret', 'g'.repeat(64), 'a'.repeat(63)]) assert.throws(() => readKey(k), (e: Error) => /FRD_BACKUP_KEY/.test(e.message) && !e.message.includes('short-secret'));
  assert.equal(readKey('ab'.repeat(32)).length, 32);
});
