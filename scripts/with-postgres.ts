import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { chmodSync, chownSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Starts a throwaway Postgres for one command. Set FRD_ADMIN_DATABASE_URL to use your own empty database instead. */
const [cmd, ...args] = process.argv.slice(2);
if (!cmd) { console.error('Usage: node scripts/with-postgres.ts <command> [args]'); process.exit(2); }
const freePort = () => new Promise<number>((ok) => { const s = createServer().listen(0, '127.0.0.1', () => { const p = (s.address() as { port: number }).port; s.close(() => ok(p)); }); });
let child: ChildProcess | null = null;
const run = (url: string) => new Promise<number>((ok) => { child = spawn(cmd, args, { stdio: 'inherit', env: { ...process.env, FRD_ADMIN_DATABASE_URL: url, FRD_THROWAWAY: '1' } }).on('exit', (c) => ok(c ?? 1)); });
// Pass Ctrl+C on and outlive the command, so that the database below is stopped and deleted.
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => { child?.kill(s); });

if (process.env['FRD_ADMIN_DATABASE_URL']) { child = spawn(cmd, args, { stdio: 'inherit' }); process.exit(await new Promise<number>((ok) => child!.on('exit', (c) => ok(c ?? 1)))); }

const root = '/usr/lib/postgresql';
let bin = process.env['PG_BIN'] ?? '';
if (!bin) { try { bin = join(root, readdirSync(root).sort((a, b) => Number(b) - Number(a))[0]!, 'bin'); } catch { bin = execFileSync('pg_config', ['--bindir'], { encoding: 'utf8' }).trim(); } }
const dir = mkdtempSync(join(tmpdir(), 'frd-pg-'));
const asRoot = process.getuid?.() === 0; // Postgres refuses to run as root
if (asRoot) { chownSync(dir, Number(execFileSync('id', ['-u', 'postgres'], { encoding: 'utf8' })), Number(execFileSync('id', ['-g', 'postgres'], { encoding: 'utf8' }))); chmodSync(dir, 0o700); }
const pg = (tool: string, a: string[]) => execFileSync(asRoot ? 'runuser' : join(bin, tool), asRoot ? ['-u', 'postgres', '--', join(bin, tool), ...a] : a, { stdio: ['ignore', 'ignore', 'inherit'], cwd: dir });
const data = join(dir, 'data'), port = await freePort();
pg('initdb', ['-D', data, '-U', 'frd_owner', '--auth=trust', '-E', 'UTF8', '--locale=C']);
pg('pg_ctl', ['-D', data, '-w', '-l', join(dir, 'log'), '-o', `-p ${port} -c listen_addresses=127.0.0.1 -k ${dir} -c fsync=off`, 'start']);
let code = 1;
try { code = await run(`postgres://frd_owner@127.0.0.1:${port}/postgres`); } finally { pg('pg_ctl', ['-D', data, '-m', 'immediate', 'stop']); rmSync(dir, { recursive: true, force: true }); }
process.exit(code);
