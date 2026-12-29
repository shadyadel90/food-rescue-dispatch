import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const text = readFileSync(new URL('../render.yaml', import.meta.url), 'utf8').split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
test('the hosting file is free, holds no secret and lets the database sleep', () => {
  const vars = [...text.matchAll(/- key: (\w+)\n\s+(\w+): (.+)/g)].map((m) => m.slice(1)); assert.equal(vars.length, text.match(/- key:/g)!.length);
  // Only these may stand here with a value. Everything else is typed at the host.
  const open: Record<string, string> = { HOST: '0.0.0.0' }; for (const [k, how, v] of vars) assert.deepEqual([how, v], k! in open ? ['value', open[k!]] : ['sync', 'false'], k);
  assert.deepEqual(vars.map(([k]) => k), ['HOST', 'FRD_DATABASE_URL', 'FRD_SECRET']); assert.ok(!text.includes('ADMIN') && !/postgres(ql)?:\/\//.test(text));
  assert.deepEqual([...text.matchAll(/plan: (.+)/g)].map((m) => m[1]), ['free']); assert.match(text, /healthCheckPath: \/healthz\n/); assert.ok(!text.includes('readyz'));
  assert.match(text, /autoDeployTrigger: "off"/); assert.ok(!/numInstances|scaling|databases:|disk:/.test(text));
});
test('no copy of a database can be committed by accident', () => {
  const rules = readFileSync(new URL('../.gitignore', import.meta.url), 'utf8').split('\n'); for (const r of ['backups/', '*.backup', '*.backup.part', '*.heads.json', '*.dump']) assert.ok(rules.includes(r), r);
});
