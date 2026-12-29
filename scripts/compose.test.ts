import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const compose = read('compose.yml'), service = (name: string) => new RegExp(`^  ${name}:[^\\n]*\\n((?:    .*\\n)+)`, 'm').exec(compose)![1]!;

test('the API container gets every reader setting that the code reads, and none has a value in the repo', () => {
  const names = [...new Set([...read('.env.example').matchAll(/^((?:FRD_(?:OPENAI|ANTHROPIC|READER)|ANTHROPIC_)\w+)=(.*)$/gm)].map((m) => { assert.equal(m[2], '', m[1]); return m[1]!; }))];
  assert.equal(names.length, 10);
  for (const n of names) assert.ok(service('api').includes(`${n}: \${${n}:-}\n`), n);
});
test('push is off in the containers until its two settings are filled in', () => {
  for (const n of ['FRD_PUSH_KEY', 'FRD_PUSH_CONTACT']) { assert.match(read('.env.example'), new RegExp(`^${n}=$`, 'm')); assert.ok(service('api').includes(`${n}: \${${n}:-}\n`), n); assert.ok(!service('setup').includes(n), n); }
});
test('the set-up gets the settings of the first organisation, and the API never sees the first password', () => {
  for (const n of ['FRD_FIRST_ORG', 'FRD_FIRST_AREA', 'FRD_FIRST_COUNTRY', 'FRD_FIRST_TIME_ZONE', 'FRD_FIRST_ADMIN_LOGIN', 'FRD_FIRST_ADMIN_PASSWORD', 'FRD_PRACTICE']) { assert.match(read('.env.example'), new RegExp(`^${n}=$`, 'm')); assert.ok(service('setup').includes(`${n}: \${${n}:-}\n`), n); assert.ok(!service('api').includes(n), n); }
});
test('the local model starts only when somebody asks for it, and nothing outside can reach it', () => {
  assert.match(service('ollama'), /profiles: \[local-model\]/); assert.doesNotMatch(service('ollama'), /ports:/);
  assert.doesNotMatch(service('api') + service('setup'), /ollama/);
});
