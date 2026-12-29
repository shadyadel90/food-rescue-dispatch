import type { Pool } from 'pg';
import { CLOSED } from '@frd/domain';

/** Copies the sample offers many times over a year, to see how the queries hold up. For a throwaway database only:
 *  it switches the triggers off to be quick, so the copied audit entries do not form a valid chain. */
export async function bulkOffers(owner: Pool, copies: number): Promise<{ offers: number; audit: number }> {
  const c = await owner.connect();
  try {
    await c.query("SET session_replication_role = 'replica'"); await c.query('SELECT setseed(0.5)');
    // One offer in 400 is still open and new. The rest are closed and spread over the year. Nine in ten belong to a neighbouring branch.
    await c.query(`CREATE TEMP TABLE made AS WITH t AS MATERIALIZED (SELECT id, tenant_id, status = ANY($2) AS closed, row_number() OVER (PARTITION BY tenant_id, status = ANY($2) ORDER BY id) - 1 AS k, count(*) OVER (PARTITION BY tenant_id, status = ANY($2)) AS size FROM offers),
        teams AS (SELECT tenant_id, row_number() OVER (ORDER BY tenant_id) - 1 AS k, count(*) OVER () AS size FROM (SELECT DISTINCT tenant_id FROM offers) x),
        want AS (SELECT n, n % 400 <> 0 AS closed, random() AS r, (n / 7) % 10 AS branch FROM generate_series(1, $1::int) n)
      SELECT gen_random_uuid() AS id, t.id AS src, w.branch, CASE WHEN w.closed THEN now() - interval '1 day' - w.r * interval '364 days' ELSE now() - w.r * interval '8 hours' END AS at
      FROM want w JOIN teams ON teams.k = w.n % teams.size JOIN t ON t.tenant_id = teams.tenant_id AND t.closed = w.closed AND t.k = (w.n / teams.size) % t.size`, [copies, CLOSED]);
    await c.query(`INSERT INTO offers (id, tenant_id, region_id, country_code, org_path, client_key, status, facts_version, row_version, state, created_at, updated_at, due_at)
      SELECT m.id, o.tenant_id, o.region_id, o.country_code, CASE WHEN m.branch = 0 THEN o.org_path ELSE (subpath(o.org_path, 0, -1)::text || '.b' || m.branch)::ltree END, 'bulk-' || m.id, o.status, o.facts_version, o.row_version,
        o.state || jsonb_build_object('id', m.id), m.at, m.at, CASE WHEN o.due_at IS NOT NULL THEN now() + interval '2 hours' END FROM made m JOIN offers o ON o.id = m.src`);
    await c.query(`INSERT INTO audit_log SELECT a.tenant_id, 1000000 + row_number() OVER (ORDER BY m.at, m.id, a.seq), a.region_id, a.country_code, m.at, a.action, a.actor_kind, a.actor_role, a.actor_id, m.id, a.delta, a.prev_hash, a.hash FROM made m JOIN audit_log a ON a.offer_id = m.src`);
    // Four in five destinations write how many people were served.
    await c.query("INSERT INTO served (offer_id, tenant_id, region_id, country_code, people, by, at) SELECT m.id, o.tenant_id, o.region_id, o.country_code, 5 + floor(random() * 60)::int, (o.state -> 'receipt' ->> 'userId')::uuid, m.at FROM made m JOIN offers o ON o.id = m.src WHERE o.status = 'RECEIVED' AND random() < 0.8");
    await c.query('DROP TABLE made'); await c.query("SET session_replication_role = 'origin'"); await c.query('VACUUM ANALYZE offers'); await c.query('VACUUM ANALYZE audit_log'); await c.query('VACUUM ANALYZE served');
    const n = async (t: string) => (await c.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${t}`)).rows[0]!.n;
    return { offers: await n('offers'), audit: await n('audit_log') };
  } finally { c.release(); }
}

interface Node { 'Node Type': string; 'Relation Name'?: string; 'Index Name'?: string; 'Actual Rows': number; 'Actual Loops': number; 'Rows Removed by Filter'?: number; Plans?: Node[] }
export interface Seen { sql: string; ms: number; blocks: number; scans: string[]; read: number }
const nodes = (p: Node): Node[] => [p, ...(p.Plans ?? []).flatMap(nodes)];
function looked(plan: Node): Pick<Seen, 'scans' | 'read'> {
  const at = nodes(plan).filter((p) => p['Relation Name'] || p['Index Name']);
  return { scans: at.map((p) => `${p['Node Type']} ${p['Index Name'] ?? p['Relation Name']}`), read: at.filter((p) => p['Relation Name']).reduce((n, p) => n + (p['Actual Rows'] + (p['Rows Removed by Filter'] ?? 0)) * p['Actual Loops'], 0) };
}
/** EXPLAIN shows a function as one box. This asks Postgres to report the query inside it: which indexes, and how many rows. */
export async function inside(owner: Pool, userId: string, scope: [tenantId: string, regionId: string, countryCode: string], sql: string, values: unknown[]): Promise<Pick<Seen, 'scans' | 'read'>> {
  const c = await owner.connect(), plans: { 'Query Text': string; Plan: Node }[] = [], hear = (m: { message?: string | undefined }) => { const at = (m.message ?? '').indexOf('{'); if (at >= 0) plans.push(JSON.parse(m.message!.slice(at)) as (typeof plans)[number]); };
  try {
    await c.query("LOAD 'auto_explain'"); await c.query('BEGIN');
    await c.query("SELECT set_config('app.tenant_id', $1, true), set_config('app.region_id', $2, true), set_config('app.country_code', $3, true), set_config('app.user_id', $4, true)", [...scope, userId]);
    await c.query("SET LOCAL auto_explain.log_min_duration = 0; SET LOCAL auto_explain.log_analyze = on; SET LOCAL auto_explain.log_nested_statements = on; SET LOCAL auto_explain.log_format = 'json'; SET LOCAL client_min_messages = 'log'");
    c.on('notice', hear); await c.query(sql, values); c.off('notice', hear); await c.query('ROLLBACK');
    return looked(plans.sort((a, b) => b['Query Text'].length - a['Query Text'].length)[0]!.Plan); // the longest text is the function's own query
  } finally { c.off('notice', hear); c.release(); }
}
/** The same pool, but every SELECT on offers and the audit trail is also explained, in the same transaction and as the same login. */
export function watch(pool: Pool, seen: Seen[]): Pool {
  const wrap = <T extends { query: Function }>(c: T): T => new Proxy(c, { get: (t, k) => {
    if (k === 'query') return async (sql: string, values?: unknown[]) => {
      if (/^SELECT[\s\S]* FROM (offers|audit_log|overview_counts)/.test(sql) && !/FOR NO KEY UPDATE/.test(sql)) {
        const [x] = (await t.query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${sql}`, values)).rows[0]['QUERY PLAN'] as [{ Plan: Node & { 'Shared Hit Blocks': number; 'Shared Read Blocks': number }; 'Execution Time': number; 'Planning Time': number }];
        seen.push({ sql, ms: x['Execution Time'] + x['Planning Time'], blocks: x.Plan['Shared Hit Blocks'] + x.Plan['Shared Read Blocks'], ...looked(x.Plan) });
      }
      return t.query(sql, values);
    };
    if (k === 'connect') return async () => wrap(await (t as unknown as Pool).connect());
    const v = Reflect.get(t, k) as unknown; return typeof v === 'function' ? v.bind(t) : v;
  } });
  return wrap(pool as unknown as { query: Function }) as unknown as Pool;
}
