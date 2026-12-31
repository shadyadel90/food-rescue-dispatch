import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { LOGINS } from '@frd/db';
import type { Manifest } from './backup.ts';
import { contents, hiddenTables, lastWords, pgEnv, pgTool, type Head } from './pg-tools.ts';
import { readKey, unseal } from './sealed-file.ts';

/** FRD_ADMIN_DATABASE_URL=... FRD_BACKUP_KEY=... npm run restore:check -- <file> [--heads <file>] [--keep <name>]
 *  Restores a backup into a new database, compares every table, walks every audit chain, and deletes that database again.
 *  With --keep it stays, under that name, when everything was right. No other database is ever changed. */
async function split(file: string, key: Buffer): Promise<{ manifest: Manifest; dump: AsyncGenerator<Buffer> }> {
  const it = unseal(file, key); let have = Buffer.alloc(0);
  const need = async (n: number) => { while (have.length < n) { const r = await it.next(); if (r.done) throw new Error('The backup is cut short'); have = Buffer.concat([have, r.value]); } };
  await need(4); const n = have.readUInt32BE(); await need(4 + n);
  const manifest = JSON.parse(have.subarray(4, 4 + n).toString()) as Manifest, rest = have.subarray(4 + n);
  return { manifest, dump: (async function* () { yield rest; yield* it; })() };
}
/** Feeds the dump to pg_restore and always reads the file to its end, because only the end shows that it is whole. */
async function pgRestore(args: string[], env: NodeJS.ProcessEnv, dump: AsyncGenerator<Buffer>): Promise<string> {
  const p = spawn(pgTool('pg_restore'), args, { env, stdio: ['pipe', 'pipe', 'pipe'] });
  let out = '', said = '', open = true; p.stdout.on('data', (d) => { out += String(d); }); p.stderr.on('data', (d) => { said = (said + String(d)).slice(-4000); });
  p.stdin.on('error', () => { open = false; }); // it closes its side when it has read enough
  const ended = new Promise<string | null>((ok) => { p.on('error', (e) => ok(e.message)); p.on('close', (code) => { open = false; ok(code === 0 ? null : lastWords(said) || `it ended with ${code}`); }); });
  try {
    for await (const b of dump) if (open && !p.stdin.write(b)) await Promise.race([new Promise((ok) => { p.stdin.once('drain', ok); p.stdin.once('close', ok); }), ended]);
  } catch (e) { p.kill(); await ended; throw e; }
  p.stdin.end(); const bad = await ended; if (bad) throw new Error(`pg_restore: ${bad}`);
  return out;
}

export interface Checked { manifest: Manifest; entries: number; skipped: string[]; kept: string | null }
export async function restoreCheck(o: { url: string; key: Buffer; file: string; heads?: Head[]; keep?: string; throwaway?: boolean }): Promise<Checked> {
  if (o.keep !== undefined && !/^[a-z][a-z0-9_]{2,40}$/.test(o.keep)) throw new Error('The name for --keep has small letters, digits and _, and starts with a letter');
  // Read once to the end before anything is made: a wrong key, a cut and a changed byte stop here.
  const first = await split(o.file, o.key), { manifest } = first, env = pgEnv(o.url);
  const lines = (await pgRestore(['--list'], env, first.dump)).split('\n');
  // Hosts such as Neon add rights for logins of their own, which exist nowhere else. They are about new tables only, and this app uses none.
  const skipped = lines.filter((l) => / DEFAULT ACL /.test(l) && l.trim().split(' ').at(-1) !== manifest.owner);
  const admin = new pg.Client({ connectionString: o.url }); await admin.connect();
  const name = o.keep ?? `restore_check_${randomBytes(6).toString('hex')}`, dir = mkdtempSync(join(tmpdir(), 'frd-restore-')); let made = false, right = false;
  try {
    const me = (await admin.query<{ name: string; free: boolean }>('SELECT rolname AS name, rolsuper AS free FROM pg_roles WHERE rolname = current_user')).rows[0]!, owner = pg.escapeIdentifier(manifest.owner);
    const missing = async (r: string) => (await admin.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [r])).rowCount === 0;
    // 023 names the owner in its policies, so another name would leave locks that find nothing.
    if (me.name !== manifest.owner && !me.free) throw new Error(`This backup belongs to the login ${manifest.owner}. Restore it with a login of that name`);
    if (await missing(manifest.owner)) { if (!o.throwaway) throw new Error(`The login ${manifest.owner} does not exist here. Make it first, or check the backup on a throwaway database`); await admin.query(`CREATE ROLE ${owner} LOGIN NOSUPERUSER NOBYPASSRLS`); }
    for (const l of LOGINS) if (await missing(l)) await admin.query(`CREATE ROLE ${l} LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE`); // as the migrations make them
    await admin.query(`CREATE DATABASE ${name} OWNER ${owner} TEMPLATE template0`); made = true; // fails when the name is taken, and then nothing is deleted
    const at = new URL(o.url); at.pathname = `/${name}`;
    writeFileSync(join(dir, 'list'), lines.filter((l) => !skipped.includes(l)).join('\n'), { mode: 0o600 });
    await pgRestore(['--exit-on-error', '--no-password', '--enable-row-security', `--dbname=${name}`, `--use-list=${join(dir, 'list')}`, ...(me.name === manifest.owner ? [] : [`--role=${manifest.owner}`])], env, (await split(o.file, o.key)).dump);
    const c = new pg.Client({ connectionString: at.toString() }); await c.connect();
    try { const entries = await compare(c, manifest, o.heads ?? []); right = true; return { manifest, entries, skipped, kept: o.keep ?? null }; } finally { await c.end(); }
  } finally {
    rmSync(dir, { recursive: true, force: true });
    try { if (made && !(right && o.keep)) await admin.query(`DROP DATABASE ${name} WITH (FORCE)`); } finally { await admin.end(); }
  }
}
async function compare(c: pg.Client, m: Manifest, kept: Head[]): Promise<number> {
  const hidden = await hiddenTables(c); if (hidden.length) throw new Error(`Row security hides rows here, so nothing can be compared: ${hidden.join(', ')}`);
  const now = await contents(c), wrong: string[] = [];
  for (const t of new Set([...Object.keys(m.tables), ...Object.keys(now.tables)])) if (m.tables[t] !== now.tables[t]) wrong.push(`${t} has ${now.tables[t] ?? 'no table'}, and had ${m.tables[t] ?? 'no table'}`);
  for (const k of Object.keys(m.locks)) if (m.locks[k] !== now.locks[k]) wrong.push(`${k}: ${now.locks[k]}, and there were ${m.locks[k]}`);
  if (JSON.stringify(m.heads) !== JSON.stringify(now.heads)) wrong.push('the newest audit entries are not the same');
  if (JSON.stringify(m.migrations) !== JSON.stringify(now.migrations)) wrong.push('the migrations are not the same');
  if (wrong.length) throw new Error(`The restored database is not the same:\n${wrong.join('\n')}`);
  // audit_check() walks the one organisation that its login may see. The owner sees all of them, so this is the same walk for each.
  const bad = (await c.query<{ tenant_id: string; seq: string; problem: string }>(`WITH e AS (SELECT a.tenant_id, a.seq, a.prev_hash, a.hash, audit_hash(a) AS own, lag(a.hash, 1, repeat('0', 64)) OVER w AS before, row_number() OVER w AS n FROM audit_log a WINDOW w AS (PARTITION BY a.tenant_id ORDER BY a.seq))
    SELECT tenant_id, seq, CASE WHEN seq <> n THEN 'an entry before this one is missing' WHEN prev_hash <> before THEN 'does not follow the entry before it' ELSE 'was changed' END AS problem FROM e WHERE seq <> n OR prev_hash <> before OR hash <> own
    UNION ALL SELECT h.tenant_id, h.seq, 'the newest entry is missing' FROM audit_heads h WHERE NOT EXISTS (SELECT 1 FROM audit_log a WHERE a.tenant_id = h.tenant_id AND a.seq = h.seq AND a.hash = h.hash)
    UNION ALL SELECT a.tenant_id, max(a.seq), 'the chain has more entries than its head says' FROM audit_log a LEFT JOIN audit_heads h USING (tenant_id) GROUP BY a.tenant_id HAVING max(a.seq) IS DISTINCT FROM max(h.seq)
    ORDER BY 1, 2 LIMIT 1`)).rows[0];
  if (bad) throw new Error(`Audit entry ${bad.seq} of ${bad.tenant_id}: ${bad.problem}`);
  // A chain that somebody rebuilt is in order by itself. Only a hash that was kept elsewhere shows it.
  for (const h of kept) if ((await c.query('SELECT 1 FROM audit_log WHERE tenant_id = $1 AND seq = $2 AND hash = $3', [h.tenant, h.seq, h.hash])).rowCount === 0) throw new Error(`Audit entry ${h.seq} of ${h.tenant} is not the one whose hash was kept. The chain was rebuilt, or this is a backup from before it`);
  return m.heads.reduce((n, h) => n + Number(h.seq), 0);
}

if (import.meta.main) {
  try {
    const args = process.argv.slice(2), after = (f: string) => { const i = args.indexOf(f); if (i < 0) return undefined; const v = args.splice(i, 2)[1]; if (!v) throw new Error(`${f} needs a value`); return v; };
    const keep = after('--keep'), given = after('--heads'), [file] = args, url = process.env['FRD_ADMIN_DATABASE_URL'];
    if (!file || args.length > 1 || !url) throw new Error('Usage: FRD_ADMIN_DATABASE_URL=... FRD_BACKUP_KEY=... npm run restore:check -- <file> [--heads <file>] [--keep <name>]');
    const beside = given ?? (existsSync(`${file}.heads.json`) ? `${file}.heads.json` : null);
    const heads = beside ? (JSON.parse(readFileSync(beside, 'utf8')) as { heads: Head[] }).heads : [];
    const r = await restoreCheck({ url, key: readKey(process.env['FRD_BACKUP_KEY']), file, heads, ...(keep ? { keep } : {}), throwaway: Boolean(process.env['FRD_THROWAWAY']) });
    console.log(`The backup of ${r.manifest.at} is whole: ${Object.keys(r.manifest.tables).length} tables with the same number of rows, ${r.entries} audit entries in order.`);
    console.log(beside ? `The audit chains go through the hashes in ${beside}.` : 'No file with audit hashes was given, so a chain that somebody rebuilt would not show.');
    console.log(r.kept ? `It stays as the database ${r.kept}. Run setup.ts on it before the API uses it.` : 'The database made for this check is deleted.');
  } catch (e) { console.error((e as Error).message); process.exit(1); }
}
