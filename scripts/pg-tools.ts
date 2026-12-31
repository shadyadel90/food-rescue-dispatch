import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { ClientBase } from 'pg';

/** What backup.ts and restore-check.ts share. */
export function pgTool(name: 'pg_dump' | 'pg_restore'): string {
  const root = '/usr/lib/postgresql';
  if (process.env['PG_BIN']) return join(process.env['PG_BIN'], name);
  try { return join(root, readdirSync(root).sort((a, b) => Number(b) - Number(a))[0]!, 'bin', name); } catch { return name; }
}
/** The address goes in by the environment, because everybody on a computer can read the arguments of a program. */
export function pgEnv(url: string): NodeJS.ProcessEnv {
  const u = new URL(url), mode = u.searchParams.get('sslmode'), tls = mode && !['disable', 'allow', 'prefer'].includes(mode);
  return { PATH: process.env['PATH'], LC_ALL: 'C', PGHOST: u.hostname, PGPORT: u.port || '5432', PGUSER: decodeURIComponent(u.username), PGDATABASE: decodeURIComponent(u.pathname.slice(1)), PGCONNECT_TIMEOUT: '30',
    ...(u.password ? { PGPASSWORD: decodeURIComponent(u.password) } : {}),
    // As the pg package does: a name that TLS asks for is also checked. sslmode=require alone would accept any certificate.
    ...(tls ? { PGSSLMODE: 'verify-full', PGSSLROOTCERT: u.searchParams.get('sslrootcert') ?? 'system' } : mode ? { PGSSLMODE: mode } : {}) };
}

export interface Head { tenant: string; seq: string; hash: string }
export interface Contents { tables: Record<string, string>; heads: Head[]; locks: Record<string, string>; migrations: string[] }
const OURS = "n.nspname <> 'information_schema' AND n.nspname !~ '^pg_'";
/** Tables that row security does not show whole to whoever is signed in. Postgres would leave rows out and say nothing, in the dump and in every count.
 *  Whole means: a policy lets this login read with nothing but "true", and no restrictive policy holds for it. */
export async function hiddenTables(c: ClientBase): Promise<string[]> {
  return (await c.query<{ t: string }>(`SELECT format('%I.%I', n.nspname, r.relname) AS t FROM pg_class r JOIN pg_namespace n ON n.oid = r.relnamespace,
      LATERAL (SELECT coalesce(bool_or(p.polpermissive AND pg_get_expr(p.polqual, p.polrelid) = 'true'), false) AS all_rows, coalesce(bool_or(NOT p.polpermissive), false) AS narrowed FROM pg_policy p
        WHERE p.polrelid = r.oid AND p.polcmd IN ('r', '*') AND EXISTS (SELECT 1 FROM unnest(p.polroles) o WHERE o = 0 OR pg_has_role(current_user, o, 'USAGE'))) p
    WHERE ${OURS} AND r.relkind IN ('r', 'p') AND row_security_active(r.oid) AND (narrowed OR NOT all_rows) ORDER BY 1`)).rows.map((r) => r.t);
}
export async function contents(c: ClientBase): Promise<Contents> {
  const names = (await c.query<{ t: string }>(`SELECT format('%I.%I', n.nspname, r.relname) AS t FROM pg_class r JOIN pg_namespace n ON n.oid = r.relnamespace WHERE ${OURS} AND r.relkind = 'r' ORDER BY 1`)).rows.map((r) => r.t);
  if (!names.includes('public.audit_heads')) throw new Error('This is not a database of Stillwarm, or it is empty');
  const tables: Record<string, string> = {};
  for (const t of names) tables[t] = (await c.query<{ n: string }>(`SELECT count(*) AS n FROM ${t}`)).rows[0]!.n;
  const heads = (await c.query<Head>('SELECT tenant_id AS tenant, seq, hash FROM audit_heads ORDER BY 1')).rows;
  const locks = (await c.query<Record<string, string>>(`SELECT (SELECT count(*) FROM pg_policy) AS policies, (SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal) AS triggers, (SELECT count(*) FROM pg_constraint k JOIN pg_namespace n ON n.oid = k.connamespace WHERE ${OURS}) AS constraints,
    (SELECT count(*) FROM pg_class r JOIN pg_namespace n ON n.oid = r.relnamespace WHERE ${OURS} AND r.relrowsecurity) AS "tables with row security", (SELECT count(*) FROM pg_class r JOIN pg_namespace n ON n.oid = r.relnamespace WHERE ${OURS} AND r.relforcerowsecurity) AS "tables that hold their owner too"`)).rows[0]!;
  return { tables, heads, locks, migrations: (await c.query<{ name: string }>('SELECT name FROM schema_migrations ORDER BY 1')).rows.map((r) => r.name) };
}
/** The last lines of what a program said, which is where it names the reason. */
export const lastWords = (text: string) => text.trim().split('\n').slice(-4).join('\n');
