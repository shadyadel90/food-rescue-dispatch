import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const file = (n: string) => fileURLToPath(new URL(`../src/${n}`, import.meta.url));
const admin = process.env['FRD_ADMIN_DATABASE_URL']!, name = `frd_serve_${process.pid}`, url = new URL(admin); url.pathname = `/${name}`;
let main: pg.Client, child: ChildProcess;
before(async () => { main = new pg.Client({ connectionString: admin }); await main.connect(); await main.query(`CREATE DATABASE ${name}`); });
after(async () => { child?.kill('SIGKILL'); await main.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`); await main.end(); });

test('setup prepares the database once, and the service starts, answers and stops cleanly', async () => {
  const env = { ...process.env, FRD_ADMIN_DATABASE_URL: url.toString(), FRD_LOGIN_PASSWORD: 'login-password', FRD_DEMO_PASSWORD: 'demo-password', FRD_SECRET: 's'.repeat(40) };
  const setup = () => { const r = spawnSync(process.execPath, [file('setup.ts')], { env, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return JSON.parse(r.stdout) as { migrations: number; demo_people: boolean }; };
  const first = setup(); assert.ok(first.migrations >= 8); assert.equal(first.demo_people, true);
  const again = setup(); assert.equal(again.migrations, 0); assert.equal(again.demo_people, false);

  const login = new URL(url); login.username = 'frd_app'; login.password = 'login-password';
  const { FRD_ADMIN_DATABASE_URL: _, ...rest } = env, port = 20_000 + (process.pid % 20_000), out: string[] = [];
  child = spawn(process.execPath, [file('serve.ts')], { env: { ...rest, FRD_DATABASE_URL: login.toString(), FRD_SECRET: 's'.repeat(40), PORT: String(port) } });
  child.stdout!.on('data', (d) => out.push(String(d))); child.stderr!.on('data', (d) => out.push(String(d)));
  for (let i = 0; i < 100 && !out.join('').includes('listening'); i++) await new Promise((r) => setTimeout(r, 50));
  assert.equal((await fetch(`http://127.0.0.1:${port}/readyz`)).status, 200, out.join(''));
  child.kill('SIGTERM'); const [code] = await once(child, 'exit'); assert.equal(code, 0, out.join(''));
  // The first round at the start may find something due among the sample offers, and says so.
  assert.deepEqual(out.join('').trim().split('\n').map((l) => (JSON.parse(l) as { msg: string }).msg).filter((m) => m !== 'timer'), ['listening', 'request', 'stopped']);
});
test('the service does not open itself to a network until it is told the https address in front of it', () => {
  const start = (more: object) => spawnSync(process.execPath, [file('serve.ts')], { env: { PATH: process.env['PATH'], FRD_DATABASE_URL: 'postgres://x@127.0.0.1:1/x', FRD_SECRET: 's'.repeat(40), PORT: '0', ...more }, encoding: 'utf8', timeout: 2500 });
  for (const more of [{ HOST: '0.0.0.0' }, { HOST: '::' }, { HOST: '0.0.0.0', FRD_PUBLIC_URL: 'http://food.example' }, { HOST: '0.0.0.0', FRD_PUBLIC_URL: 'food.example' }, { FRD_PUBLIC_URL: 'http://food.example' }]) { const r = start(more); assert.equal(r.status, 1, JSON.stringify(more)); assert.match(r.stderr, /FRD_PUBLIC_URL/); }
  for (const more of [{}, { HOST: '0.0.0.0', FRD_PUBLIC_URL: 'https://food.example' }, { HOST: '0.0.0.0', FRD_PUBLIC_URL: 'http://localhost:8787' }, { HOST: '0.0.0.0', RENDER_EXTERNAL_URL: 'https://stillwarm.example' }]) assert.match(start(more).stdout, /listening/, JSON.stringify(more));
});
