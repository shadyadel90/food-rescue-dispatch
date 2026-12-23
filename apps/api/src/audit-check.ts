import { poolFor, withScope } from '@frd/db';

/** Walks the audit chain of one tenant. Exits with 1 when an entry was changed or is missing. Its login can only read.
 *  FRD_DATABASE_URL carries the password of the service logins, as for serve.ts. */
const [tenantId] = process.argv.slice(2), url = process.env['FRD_DATABASE_URL'] ?? process.env['FRD_ADMIN_DATABASE_URL'];
if (!tenantId || !url) { console.error('Usage: FRD_DATABASE_URL=... npm run audit:check -- <tenant id>'); process.exit(2); }
const pool = poolFor(url, 'frd_audit'), scope = { tenantId, regionId: '', countryCode: '', orgPath: '', userId: '' };
const [bad, head] = await withScope(pool, scope, async (c) => [(await c.query<{ seq: string; problem: string }>('SELECT * FROM audit_check()')).rows[0], (await c.query<{ seq: string; hash: string }>('SELECT seq, hash FROM audit_heads')).rows[0]] as const);
await pool.end();
// A mistyped id and an emptied chain look the same, so neither may read as a pass.
if (!head && !bad) { console.error('No entries for this tenant'); process.exit(1); }
if (bad) { console.error(`Entry ${bad.seq}: ${bad.problem}`); process.exit(1); }
// Someone with the owner's login could rebuild the whole chain. A copy of this line kept elsewhere would show it.
console.log(`${head!.seq} entries, all in order. Newest: ${head!.hash}`);
