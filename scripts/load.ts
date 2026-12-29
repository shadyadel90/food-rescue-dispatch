import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import { JUDGES, type Command } from '@frd/domain';
import { seedDemo } from '../apps/api/src/index.ts';
import { freshDb } from '../packages/db/test/helpers.ts';

/** npm run load [-- people runs seconds]
 *  Starts the real server on a throwaway database. Made-up people sign in, keep their list and inbox open as the web page does, and some take an offer from start to end at the same time.
 *  It says what this computer did. A small host does less, and nothing here was measured on one. */
const PASSWORD = 'load-check-only', EVERY = 10_000;
export interface Load { rows: { what: string; n: number; p50: number; p95: number; max: number }[]; errors: Record<string, number>; finished: number; memoryMb: number }
const freePort = () => new Promise<number>((ok) => { const s = createServer().listen(0, '127.0.0.1', () => { const p = (s.address() as { port: number }).port; s.close(() => ok(p)); }); });
const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

export async function load(o: { people: number; runs: number; seconds: number }): Promise<Load> {
  const db = await freshDb(), took = new Map<string, number[]>(), errors: Record<string, number> = {}, port = await freePort();
  const demo = await seedDemo(db.owner, PASSWORD), t = demo.GB.tenantId;
  // The rules look at the clock. Here it is about noon, whatever hour the check runs at. In the names of these zones the sign is turned round.
  const ahead = ((12 - new Date().getUTCHours() + 36) % 24) - 12, zone = `Etc/GMT${ahead > 0 ? '-' : '+'}${Math.abs(ahead)}`;
  await db.owner.query('UPDATE regions SET time_zone = $2 WHERE tenant_id = $1', [t, zone]);
  const roles = ['volunteer', 'donor', 'charity', 'dispatcher'], logins = Array.from({ length: o.people }, (_, i) => ({ role: roles[i % 4]!, login: `${roles[i % 4]}-load-${Math.floor(i / 4)}` }));
  if (o.people < o.runs * 4) throw new Error('Each run needs four people of its own');
  for (const p of logins) await db.owner.query("INSERT INTO people (id, tenant_id, region_id, country_code, org_path, role, login, display_name, password_hash, place_id) SELECT $1, tenant_id, region_id, country_code, org_path, role, $2, 'Made up for the load check', password_hash, place_id FROM people WHERE login = $3", [randomUUID(), p.login, `${p.role}-gb`]);

  // Only what the server needs, so that no key for a model in this shell can reach it.
  const url = new URL(db.url); url.username = 'frd_app';
  const server = spawn(process.execPath, [fileURLToPath(new URL('../apps/api/src/serve.ts', import.meta.url))], { env: { PATH: process.env['PATH'], NODE_ENV: 'production', FRD_DATABASE_URL: url.toString(), FRD_SECRET: 's'.repeat(40), PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] });
  let said = ''; server.stderr.on('data', (d) => { said += String(d); });
  try {
    await new Promise<void>((ok, no) => { server.stdout.on('data', (d) => { if (String(d).includes('listening')) ok(); }); server.once('exit', () => no(new Error(`The server did not start. ${said}`))); });
    const call = async (what: string, method: string, path: string, token: string | null, body?: unknown): Promise<any> => {
      const from = performance.now(); let status = 'no answer', out: any = null;
      try { const r = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }); out = await r.json(); status = r.ok ? '' : `${r.status} ${String(out?.error)}`; } catch { /* counted below */ }
      took.set(what, [...(took.get(what) ?? []), performance.now() - from]);
      if (status) { const k = `${what}: ${status}`; errors[k] = (errors[k] ?? 0) + 1; return null; }
      return out;
    };
    const tokens = new Map<string, string>(), queue = [...logins];
    await Promise.all(Array.from({ length: 10 }, async () => { for (let p = queue.shift(); p; p = queue.shift()) { const r = await call('Sign in, ten at once', 'POST', '/v1/sessions', null, { branch: 'london', login: p.login, password: PASSWORD }); if (r) tokens.set(p.login, r.token); } }));

    let finished = 0; const from = Date.now(), whole = o.seconds * 1000;
    const watch = async (login: string, i: number) => {
      const token = tokens.get(login); if (!token) return;
      // People do not all look in the same second. The looks are counted out, because a timer may ring a moment early.
      for (let at = (i / o.people) * Math.min(EVERY, whole); at < whole; at += EVERY) { await sleep(Math.max(0, from + at - Date.now())); await Promise.all([call('Open list', 'GET', '/v1/offers', token), call('Inbox', 'GET', '/v1/inbox', token)]); }
    };
    const run = async (n: number) => {
      const as = (role: string) => tokens.get(`${role}-load-${n}`) ?? null, ago = (h: number) => new Date(Date.now() - h * 3600_000).toISOString(); let offer: any;
      const step = async (role: string, c: { type: Command['type']; [k: string]: unknown }) => { const r = await call('One step of a run', 'POST', `/v1/offers/${offer.id}/commands`, as(role), { ...c, ...(JUDGES.includes(c.type) ? { seen: offer.factsVersion } : {}) }); if (!r) throw new Error(c.type); offer = r.offer; };
      const code = async (role: string, which: string) => { const r = await call('Read a code', 'GET', `/v1/offers/${offer.id}/${which}`, as(role)); if (!r) throw new Error(which); return r.code as string; };
      try {
        offer = (await call('Make an offer', 'POST', '/v1/offers', as('donor'), { clientKey: randomUUID(), message: '20 plain loaves, baked this morning, wrapped', photos: [] }))?.offer; if (!offer) return;
        await step('donor', { type: 'confirmFacts', lines: [{ ...offer.draftLines[0], bakedAt: ago(2), allergens: ['gluten_wheat'], packaged: true, packagingDamaged: false, leftUnattended: false, servedBefore: false, homeMade: false, spoilage: [], needsChilling: false }] });
        await step('dispatcher', { type: 'approve' }); await step('charity', { type: 'charityRespond', answer: 'accept_all' }); await step('volunteer', { type: 'claim' });
        await step('volunteer', { type: 'handover', code: await code('donor', 'handover-code'), counts: { [offer.lines[0].lineId]: 20 }, spoilage: [], packagingDamaged: false });
        await step('volunteer', { type: 'arrive', code: await code('charity', 'arrival-code') }); await step('charity', { type: 'receive', result: 'received' });
        if (offer.status === 'RECEIVED') finished++;
      } catch { /* the step that failed is among the errors, and the run does not count as finished */ }
    };
    await Promise.all([...logins.map((p, i) => watch(p.login, i)), ...Array.from({ length: o.runs }, (_, n) => run(n))]);
    let memory = 0; try { memory = Number(/VmHWM:\s+(\d+)/.exec(readFileSync(`/proc/${server.pid}/status`, 'utf8'))?.[1] ?? 0) / 1024; } catch { /* only Linux says it */ }
    const rows = [...took].map(([what, all]) => { const s = all.sort((a, b) => a - b), at = (p: number) => Math.round(s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)]!); return { what, n: s.length, p50: at(0.5), p95: at(0.95), max: at(1) }; });
    return { rows, errors, finished, memoryMb: Math.round(memory) };
  } finally { if (server.exitCode === null) { server.kill('SIGTERM'); await once(server, 'exit'); } await db.close(); }
}

if (import.meta.main) {
  if (!process.env['FRD_THROWAWAY']) { console.error('The load check runs only on a throwaway database. Unset FRD_ADMIN_DATABASE_URL and use: npm run load'); process.exit(2); }
  const [people = 200, runs = 20, seconds = 60] = process.argv.slice(2).map(Number), r = await load({ people, runs, seconds });
  console.log(`${people} made-up people for ${seconds} seconds, ${runs} runs at once. ${cpus().length} processors (${cpus()[0]?.model.trim()}), Node ${process.version}, ${new Date().toISOString().slice(0, 10)}. Milliseconds.`);
  console.table(r.rows); console.log(`Runs finished: ${r.finished} of ${runs}. Most memory of the server: ${r.memoryMb} MB.`); console.log('Errors:', Object.keys(r.errors).length ? r.errors : 'none');
  if (r.finished < runs || Object.keys(r.errors).length) process.exit(1);
}
