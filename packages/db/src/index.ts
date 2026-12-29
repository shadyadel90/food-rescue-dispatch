import { readdir, readFile } from 'node:fs/promises';
import pg from 'pg';

export interface DbScope { tenantId: string; regionId: string; countryCode: string; orgPath: string; userId: string }
export type DbRole = 'frd_app' | 'frd_rules' | 'frd_ai' | 'frd_audit' | 'frd_timer';
export type Client = pg.PoolClient;

const MIGRATIONS = new URL('../migrations/', import.meta.url);
/** Runs each new file once, in name order, each in its own transaction. */
export async function migrate(adminUrl: string): Promise<string[]> {
  const c = new pg.Client({ connectionString: adminUrl });
  await c.connect();
  try {
    await c.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, at timestamptz NOT NULL DEFAULT now())');
    const done = new Set((await c.query<{ name: string }>('SELECT name FROM schema_migrations')).rows.map((r) => r.name));
    const todo = (await readdir(MIGRATIONS)).filter((f) => f.endsWith('.sql') && !done.has(f)).sort();
    for (const f of todo) {
      await c.query('BEGIN');
      try { await c.query(await readFile(new URL(f, MIGRATIONS), 'utf8')); await c.query('INSERT INTO schema_migrations (name) VALUES ($1)', [f]); await c.query('COMMIT'); }
      catch (e) { await c.query('ROLLBACK'); throw new Error(`Migration ${f} failed: ${(e as Error).message}`, { cause: e }); }
    }
    return todo;
  } finally { await c.end(); }
}
/** Which migrations this build has and the database does not. Empty means it is safe to take requests. */
export async function missingMigrations(app: pg.Pool): Promise<string[]> {
  const done = new Set((await app.query<{ name: string }>('SELECT name FROM schema_migrations')).rows.map((r) => r.name));
  return (await readdir(MIGRATIONS)).filter((f) => f.endsWith('.sql') && !done.has(f));
}
/** Every login the services use. The owner is not one of them. */
export const LOGINS = ['frd_app', 'frd_rules', 'frd_ai', 'frd_audit', 'frd_timer'] as const satisfies readonly DbRole[];
export async function setLoginPasswords(owner: pg.Client | pg.Pool, password: string): Promise<void> {
  for (const role of LOGINS) await owner.query(`ALTER ROLE ${role} PASSWORD ${pg.escapeLiteral(password)}`);
}
/** The same database under another login. A password in the address is kept. */
export function poolFor(adminUrl: string, role: DbRole, { waitMs = 5_000, runMs = 15_000, idleMs = 30_000 } = {}): pg.Pool {
  const u = new URL(adminUrl); u.username = role;
  return new pg.Pool({ connectionString: u.toString(), max: 5, connectionTimeoutMillis: waitMs, statement_timeout: runMs, idle_in_transaction_session_timeout: idleMs });
}
/** One of the time limits above was reached. Nothing was saved, so the same request may be sent again. */
export const outOfTime = (e: unknown): boolean => ['57014', '25P03'].includes((e as { code?: string } | null)?.code ?? '') || (e instanceof Error && /^(timeout exceeded when trying to connect|Connection terminated due to connection timeout)$/.test(e.message));
const lost = () => {}; // the query that waits on it, or the next one, gives the error
/** Every query runs inside a scope. The settings are local to the transaction, so a pooled connection never carries one over. */
export async function withScope<T>(pool: pg.Pool, s: DbScope, fn: (c: Client) => Promise<T>): Promise<T> {
  const c = await pool.connect(); c.on('error', lost); // without a listener a lost connection would end the process
  try {
    await c.query('BEGIN');
    await c.query("SELECT set_config('app.tenant_id', $1, true), set_config('app.region_id', $2, true), set_config('app.country_code', $3, true), set_config('app.org_path', $4, true), set_config('app.user_id', $5, true)", [s.tenantId, s.regionId, s.countryCode, s.orgPath, s.userId]);
    const out = await fn(c);
    await c.query('COMMIT');
    return out;
  } catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; } finally { c.off('error', lost); c.release(); }
}
