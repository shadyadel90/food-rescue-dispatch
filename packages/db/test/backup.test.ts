import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { sampleOffers, seedDemo } from '../../../apps/api/src/index.ts';
import { backup } from '../../../scripts/backup.ts';
import { restoreCheck } from '../../../scripts/restore-check.ts';
import { poolFor, withScope } from '../src/index.ts';
import { freshDb, type Db } from './helpers.ts';

/** The owner here is an ordinary login that row security holds, as on a hosted Postgres. `root` is a superuser: it sees everything, so it can tell what is missing. */
const key = randomBytes(32), dir = mkdtempSync(join(tmpdir(), 'frd-backup-')); let db: Db, root: pg.Pool, ownerName: string, folder = 0;
const asRoot = (url: string) => { const u = new URL(url), a = new URL(process.env['FRD_ADMIN_DATABASE_URL']!); u.username = a.username; u.password = a.password; return u.toString(); };
const take = () => backup({ url: db.url, key, folder: join(dir, String(++folder)) });
const databases = async () => (await root.query<{ datname: string }>("SELECT datname FROM pg_database WHERE datname LIKE 'restore_check_%' OR datname LIKE 'kept_%'")).rows.map((r) => r.datname);
const counts = async (p: pg.Pool) => { const out: Record<string, string> = {}; for (const { t } of (await p.query<{ t: string }>("SELECT relname AS t FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind = 'r' ORDER BY 1")).rows) out[t] = (await p.query<{ n: string }>(`SELECT count(*) AS n FROM ${t}`)).rows[0]!.n; return out; };
before(async () => {
  db = await freshDb({ plain: true }); root = new pg.Pool({ connectionString: asRoot(db.url), max: 2 }); ownerName = new URL(db.url).username;
  await root.query(`ALTER ROLE ${ownerName} CREATEDB`);
  const demo = await seedDemo(root, 'x'); await sampleOffers({ owner: root, pools: db, demo, secret: 's'.repeat(40), now: Date.now() });
});
after(async () => { await root.end(); await db.close(); rmSync(dir, { recursive: true, force: true }); });

test('an ordinary owner makes a backup with every row of every table, and the restored database works like the first', async () => {
  const who = (await db.owner.query<{ free: boolean }>('SELECT rolsuper OR rolbypassrls AS free FROM pg_roles WHERE rolname = current_user')).rows[0]!; assert.equal(who.free, false);
  const b = await take(), real = await counts(root);
  assert.deepEqual(b.manifest.tables, Object.fromEntries(Object.entries(real).map(([t, n]) => [`public.${t}`, n]))); for (const t of ['people', 'offers', 'audit_log', 'rule_results', 'approvals', 'offer_events']) assert.ok(Number(real[t]) > 0, t);
  const open = readFileSync(b.heads, 'utf8'); assert.deepEqual(Object.keys(JSON.parse(open)), ['at', 'heads']); assert.ok(!readFileSync(b.file).includes('dispatcher-eg'));
  const kept = `kept_${process.pid}`, r = await restoreCheck({ url: db.url, key, file: b.file, heads: b.manifest.heads, keep: kept }); assert.equal(r.kept, kept); assert.ok(r.entries > 0);
  const at = new URL(db.url); at.pathname = `/${kept}`; const copy = new pg.Pool({ connectionString: asRoot(at.toString()), max: 1 }), audit = poolFor(at.toString(), 'frd_audit'), app = poolFor(at.toString(), 'frd_app');
  try {
    assert.deepEqual(await counts(copy), real);
    for (const h of b.manifest.heads) assert.deepEqual((await withScope(audit, { tenantId: h.tenant, regionId: '', countryCode: '', orgPath: '', userId: '' }, (c) => c.query('SELECT * FROM audit_check()'))).rows, []);
    assert.equal((await app.query('SELECT 1 FROM offers')).rowCount, 0, 'row security came back too');
    await assert.rejects(copy.query("UPDATE audit_log SET action = 'x'"), /append|only/i);
    await assert.rejects(restoreCheck({ url: db.url, key, file: b.file, keep: kept }), /already exists/); assert.deepEqual(await counts(copy), real, 'a database that was there is left alone');
  } finally { await Promise.all([copy, audit, app].map((p) => p.end())); await root.query(`DROP DATABASE ${kept}`); } // a pool says that it has ended a moment before its connections have. This waits for them, and FORCE would cut them off
  assert.equal((await restoreCheck({ url: db.url, key, file: b.file })).kept, null); assert.deepEqual(await databases(), []);
});
test('a login that cannot see every row gets no backup, and no half of one', async () => {
  const none = async (tables: RegExp) => { await assert.rejects(take(), (e: Error) => /No backup was made/.test(e.message) && tables.test(e.message)); assert.throws(() => readdirSync(join(dir, String(folder)))); };
  await root.query('ALTER POLICY owner_reads ON offers RENAME TO away; ALTER POLICY away ON offers TO frd_app'); // as after a restore under another name
  try { await none(/public\.offers$/); } finally { await root.query(`ALTER POLICY away ON offers TO ${ownerName}; ALTER POLICY away ON offers RENAME TO owner_reads`); }
  await root.query("CREATE POLICY narrow ON people AS RESTRICTIVE FOR SELECT USING (role <> 'admin')");
  try { await none(/public\.people$/); } finally { await root.query('DROP POLICY narrow ON people'); }
  await root.query('CREATE TABLE forgotten (n int); ALTER TABLE forgotten ENABLE ROW LEVEL SECURITY');
  try { await none(/public\.forgotten$/); } finally { await root.query('DROP TABLE forgotten'); }
  await root.query('CREATE TABLE forgotten (n int)'); // seen by no policy, and not readable: pg_dump or the count stops it
  try { await assert.rejects(take(), /permission denied/); assert.throws(() => readdirSync(join(dir, String(folder)))); } finally { await root.query('DROP TABLE forgotten'); }
});
test('a wrong key, a cut file and a changed byte each fail, and leave no database behind', async () => {
  const b = await take(), whole = readFileSync(b.file), bad = join(dir, 'bad'), check = (file: string, k = key) => restoreCheck({ url: db.url, key: k, file });
  await assert.rejects(check(b.file, randomBytes(32)), /key is wrong/);
  writeFileSync(bad, whole.subarray(0, whole.length - 40)); await assert.rejects(check(bad), /cut short/);
  const changed = Buffer.from(whole); changed[whole.length >> 1]! ^= 1; writeFileSync(bad, changed); await assert.rejects(check(bad), /changed/);
  assert.deepEqual(await databases(), []);
});
test('a changed audit entry is found, and so is a chain that somebody rebuilt', async () => {
  const before = await take(), c = await root.connect(), id = (await root.query<{ tenant_id: string }>('SELECT tenant_id FROM audit_heads ORDER BY seq DESC LIMIT 1')).rows[0]!.tenant_id;
  const old = (await root.query<{ actor_role: string | null; hash: string }>('SELECT actor_role, hash FROM audit_log WHERE tenant_id = $1 AND seq = 2', [id])).rows[0]!;
  const rehash = async () => { const last = (await c.query<{ n: number }>('SELECT max(seq)::int AS n FROM audit_log WHERE tenant_id = $1', [id])).rows[0]!.n; for (let s = 2; s <= last; s++) { await c.query('UPDATE audit_log SET prev_hash = (SELECT hash FROM audit_log WHERE tenant_id = $1 AND seq = $2 - 1) WHERE tenant_id = $1 AND seq = $2', [id, s]); await c.query('UPDATE audit_log a SET hash = audit_hash(a) WHERE tenant_id = $1 AND seq = $2', [id, s]); } await c.query('UPDATE audit_heads h SET hash = (SELECT hash FROM audit_log WHERE tenant_id = $1 AND seq = h.seq) WHERE tenant_id = $1', [id]); };
  await c.query("SET session_replication_role = 'replica'");
  try {
    await c.query("UPDATE audit_log SET actor_role = 'nobody' WHERE tenant_id = $1 AND seq = 2", [id]);
    await assert.rejects(restoreCheck({ url: db.url, key, file: (await take()).file }), new RegExp(`Audit entry 2 of ${id}: was changed`));
    await rehash(); const rebuilt = await take();
    await restoreCheck({ url: db.url, key, file: rebuilt.file }); // in order by itself
    await assert.rejects(restoreCheck({ url: db.url, key, file: rebuilt.file, heads: before.manifest.heads }), /rebuilt/);
  } finally { await c.query('UPDATE audit_log SET actor_role = $2 WHERE tenant_id = $1 AND seq = 2', [id, old.actor_role]); await rehash(); await c.query("SET session_replication_role = 'origin'"); c.release(); }
  assert.deepEqual((await take()).manifest.heads, before.manifest.heads); assert.deepEqual(await databases(), []);
});
test('it goes only to an owner of the same name, and rights that a host added for itself are left out', async () => {
  const gone = `gone_${process.pid}`, host = `host_${process.pid}`; await root.query(`CREATE ROLE ${host}; ALTER DEFAULT PRIVILEGES FOR ROLE ${host} IN SCHEMA public GRANT ALL ON TABLES TO ${host}`);
  const b = await take(), url = process.env['FRD_ADMIN_DATABASE_URL']!, other = new URL(db.url); other.username = host;
  await root.query(`ALTER DEFAULT PRIVILEGES FOR ROLE ${host} IN SCHEMA public REVOKE ALL ON TABLES FROM ${host}; ALTER ROLE ${host} LOGIN CREATEDB`);
  await assert.rejects(restoreCheck({ url: other.toString(), key, file: b.file }), /belongs to the login/);
  const r = await restoreCheck({ url, key, file: b.file }).catch((e: Error) => e);
  // The grant to a login that is here still works. Without that login it would stop the restore, so it is left out either way.
  assert.ok(!(r instanceof Error), String(r)); assert.equal(r.skipped.length, 1);
  await root.query(`DROP OWNED BY ${host}`); await root.query(`DROP ROLE ${host}`);
  await root.query(`ALTER ROLE ${ownerName} RENAME TO ${gone}`);
  try {
    await assert.rejects(restoreCheck({ url, key, file: b.file }), /does not exist here/);
    assert.equal((await restoreCheck({ url, key, file: b.file, heads: b.manifest.heads, throwaway: true })).kept, null);
  } finally { await root.query(`DROP ROLE IF EXISTS ${ownerName}`); await root.query(`ALTER ROLE ${gone} RENAME TO ${ownerName}`); }
  assert.deepEqual(await databases(), []);
});
test('the address of a pool is refused', async () => { await assert.rejects(backup({ url: 'postgres://o@ep-made-up-pooler.example.invalid/db', key, folder: dir }), /without -pooler/); });
