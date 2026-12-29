import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import pg from 'pg';
import { contents, hiddenTables, lastWords, pgEnv, pgTool, type Contents } from './pg-tools.ts';
import { readKey, seal } from './sealed-file.ts';

/** FRD_ADMIN_DATABASE_URL=... FRD_BACKUP_KEY=... npm run backup [-- folder]
 *  Writes an encrypted copy of the whole database, and beside it a small open file with the newest audit hash of each organisation. */
export interface Manifest extends Contents { at: string; owner: string }

export async function backup(o: { url: string; key: Buffer; folder: string }): Promise<{ file: string; heads: string; manifest: Manifest }> {
  if (/-pooler\./.test(new URL(o.url).hostname)) throw new Error('Use the direct address of the database, without -pooler. A copy through a pool cannot be taken at one moment');
  const c = new pg.Client({ connectionString: o.url }); await c.connect();
  let file = '', part = '';
  try {
    // The counts and the copy see the same moment, also while people are working.
    await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY'); await c.query("SET LOCAL idle_in_transaction_session_timeout = 0; SET LOCAL row_security = on");
    const hidden = await hiddenTables(c);
    if (hidden.length) throw new Error(`No backup was made. Row security hides rows of these tables from this login, so the copy would not be whole: ${hidden.join(', ')}`);
    const { snapshot, owner, at } = (await c.query<{ snapshot: string; owner: string; at: string }>(`SELECT pg_export_snapshot() AS snapshot, (SELECT pg_get_userbyid(relowner) FROM pg_class WHERE oid = 'public.audit_heads'::regclass) AS owner, to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS at`)).rows[0]!;
    const manifest: Manifest = { at, owner, ...await contents(c) };
    mkdirSync(o.folder, { recursive: true, mode: 0o700 });
    file = join(o.folder, `stillwarm-${at.replaceAll(':', '')}.backup`); part = `${file}.part`;
    // Row security stays on for the dump: an ordinary owner is held by it, and the check above showed that it hides nothing.
    const dump = spawn(pgTool('pg_dump'), ['--format=custom', '--enable-row-security', '--no-password', `--snapshot=${snapshot}`], { env: pgEnv(o.url), stdio: ['ignore', 'pipe', 'pipe'] });
    let said = ''; dump.stderr.on('data', (d) => { said = (said + String(d)).slice(-4000); });
    const ended = new Promise<string | null>((ok) => { dump.on('error', (e) => ok(e.message)); dump.on('close', (code) => ok(code === 0 ? null : lastWords(said) || `it ended with ${code}`)); });
    const source = async function* () {
      const text = Buffer.from(JSON.stringify(manifest)), len = Buffer.alloc(4); len.writeUInt32BE(text.length); yield Buffer.concat([len, text]);
      yield* dump.stdout as AsyncIterable<Buffer>;
      const bad = await ended; if (bad) throw new Error(`No backup was made. pg_dump: ${bad}`); // before the last piece is sealed
    };
    try { await seal(part, o.key, source()); } catch (e) { dump.kill(); if ((e as { code?: string }).code !== 'EEXIST') await rm(part, { force: true }); throw e; }
    const heads = `${file}.heads.json`;
    await writeFile(heads, `${JSON.stringify({ at, heads: manifest.heads }, null, 1)}\n`, { flag: 'wx' });
    await rename(part, file); // the real name appears only when the file is whole
    return { file, heads, manifest };
  } finally { await c.end(); }
}

if (import.meta.main) {
  try {
    const url = process.env['FRD_ADMIN_DATABASE_URL']; if (!url) throw new Error('Set FRD_ADMIN_DATABASE_URL to the login that owns the database');
    const { file, heads, manifest: m } = await backup({ url, key: readKey(process.env['FRD_BACKUP_KEY']), folder: process.argv[2] ?? 'backups' });
    console.log(`${file}\n${heads}\n${Object.keys(m.tables).length} tables, ${Object.values(m.tables).reduce((n, x) => n + Number(x), 0)} rows, ${m.heads.length} audit chains.\nIt counts as a backup only after restore-check has read it.`);
  } catch (e) { console.error((e as Error).message); process.exit(1); }
}
