import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { open } from 'node:fs/promises';

/** A file that nobody can read, change, reorder or cut without the key.
 *  Layout: MAGIC, 32 random bytes, then frames of [4 bytes: length][AES-256-GCM text][16 bytes: tag].
 *  The random bytes make a key for this one file, so the nonce can count the frames. Its last byte marks the last frame: that is how a missing end is noticed. */
const MAGIC = Buffer.from('STILLWARM1'), SALT = 32, TAG = 16, CHUNK = 64 * 1024;
const fileKey = (key: Buffer, salt: Buffer) => Buffer.from(hkdfSync('sha256', key, salt, MAGIC, 32));
const nonce = (n: number, last: boolean) => { const b = Buffer.alloc(12); b.writeUInt32BE(n, 7); b[11] = last ? 1 : 0; return b; };

export function readKey(text: string | undefined): Buffer {
  // Never says what stands in it.
  if (!text || !/^[0-9a-f]{64}$/i.test(text)) throw new Error('FRD_BACKUP_KEY has to be 64 characters of 0-9 and a-f. Make one with: openssl rand -hex 32');
  return Buffer.from(text, 'hex');
}

async function* pieces(source: AsyncIterable<Buffer>): AsyncGenerator<[Buffer, boolean]> {
  let have: Buffer[] = [], size = 0;
  for await (const b of source) {
    have.push(b); size += b.length;
    if (size <= CHUNK) continue;
    let all = Buffer.concat(have);
    for (; all.length > CHUNK; all = all.subarray(CHUNK)) yield [all.subarray(0, CHUNK), false];
    have = [all]; size = all.length;
  }
  yield [Buffer.concat(have), true];
}
/** Writes a new file that only this user may read. It throws when the file exists, or when the source ends with an error. */
export async function seal(path: string, key: Buffer, source: AsyncIterable<Buffer>): Promise<void> {
  const f = await open(path, 'wx', 0o600);
  try {
    const salt = randomBytes(SALT), head = Buffer.concat([MAGIC, salt]), k = fileKey(key, salt); let n = 0;
    await f.appendFile(head);
    for await (const [plain, last] of pieces(source)) {
      const c = createCipheriv('aes-256-gcm', k, nonce(n++, last)); c.setAAD(head);
      const text = Buffer.concat([c.update(plain), c.final()]), len = Buffer.alloc(4); len.writeUInt32BE(text.length);
      await f.appendFile(Buffer.concat([len, text, c.getAuthTag()]));
    }
    await f.sync();
  } finally { await f.close(); }
}
/** Gives back what was sealed, piece by piece. Each piece was checked before it is handed out. Only when this ends without an error was the file whole. */
export async function* unseal(path: string, key: Buffer): AsyncGenerator<Buffer> {
  const stream = createReadStream(path, { highWaterMark: CHUNK }), it = stream[Symbol.asyncIterator]() as AsyncIterator<Buffer>;
  let have = Buffer.alloc(0);
  const take = async (n: number): Promise<Buffer> => {
    while (have.length < n) { const r = await it.next(); if (r.done) throw new Error('The backup is cut short'); have = Buffer.concat([have, r.value]); }
    const out = have.subarray(0, n); have = have.subarray(n); return out;
  };
  try {
    const magic = await take(MAGIC.length); if (!magic.equals(MAGIC)) throw new Error('This is not a backup of Stillwarm');
    const salt = Buffer.from(await take(SALT)), head = Buffer.concat([MAGIC, salt]), k = fileKey(key, salt);
    for (let n = 0; ; n++) {
      const len = (await take(4)).readUInt32BE(); if (len > CHUNK) throw new Error('The backup was changed');
      const text = await take(len), tag = await take(TAG);
      const read = (last: boolean): Buffer | null => { const d = createDecipheriv('aes-256-gcm', k, nonce(n, last), { authTagLength: TAG }); d.setAAD(head); d.setAuthTag(tag); try { return Buffer.concat([d.update(text), d.final()]); } catch { return null; } };
      const more = read(false); if (more) { yield more; continue; }
      const end = read(true); if (!end) throw new Error(n === 0 ? 'The key is wrong, or the backup was changed' : 'The backup was changed');
      if (have.length || !(await it.next()).done) throw new Error('The backup was changed: something was added at its end');
      yield end; return;
    }
  } finally { stream.destroy(); }
}
