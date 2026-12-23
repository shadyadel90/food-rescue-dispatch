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
export function poolFor(adminUrl: string, role: DbRole): pg.Pool {
  const u = new URL(adminUrl); u.username = role;
  return new pg.Pool({ connectionString: u.toString(), max: 5 });
}
/** Every query runs inside a scope. The settings are local to the transaction, so a pooled connection never carries one over. */
export async function withScope<T>(pool: pg.Pool, s: DbScope, fn: (c: Client) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    await c.query("SELECT set_config('app.tenant_id', $1, true), set_config('app.region_id', $2, true), set_config('app.country_code', $3, true), set_config('app.org_path', $4, true), set_config('app.user_id', $5, true)", [s.tenantId, s.regionId, s.countryCode, s.orgPath, s.userId]);
    const out = await fn(c);
    await c.query('COMMIT');
    return out;
  } catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; } finally { c.release(); }
}
