import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { CLOSE_REASONS, KIND_OF, REFUSE_REASONS, STATUSES } from '@frd/domain';
import { food, sample, words } from './build.ts';

const root = new URL('../', import.meta.url), read = (f: string) => readFileSync(new URL(f, root), 'utf8');
const kotlin = ['core/src/main/', 'app/src/main/'].flatMap((d) => readdirSync(new URL(d, root), { recursive: true }).map(String).filter((f) => f.endsWith('.kt')).map((f) => ({ f, text: read(d + f) })));
const en = words('en'), ar = words('ar');

test('both languages have the same words, with the same gaps to fill', () => {
  assert.deepEqual(Object.keys(en).sort(), Object.keys(ar).sort());
  for (const [k, v] of Object.entries(en)) { assert.doesNotMatch(v, /undefined|\[object|=>|iPhone/, k); assert.doesNotMatch(ar[k]!, /آيفون/, k); assert.deepEqual([...ar[k]!.matchAll(/\{\d\}/g)].map(String).sort(), [...v.matchAll(/\{\d\}/g)].map(String).sort(), k); }
});
test('every word that a screen asks for exists', () => {
  let asked = 0;
  for (const { f, text } of kotlin) for (const [, key] of text.matchAll(/\bw(?:\.has)?\("([^"]+)"/g)) {
    asked++; const [head, ...rest] = key!.split(/\$\{[^}]*\}|\$\w+/), tail = rest.at(-1);
    assert.ok(tail === undefined ? key! in en : Object.keys(en).some((k) => k.startsWith(head!) && k.endsWith(tail)), `${f}: "${key}"`);
  }
  assert.ok(asked > 120, String(asked));
});
test('no screen has a sentence written into it, so nothing stays in English on an Arabic phone', () => {
  for (const { f, text } of kotlin.filter((x) => x.f.includes('ui/'))) for (const [, s] of text.matchAll(/(?:Txt|Title|Quiet|Small|MainButton|QuietButton|LinkRow|Fact|Notice|Sure)\("([^"$]*[A-Za-z]{2,}[^"$]*)"/g)) assert.ok(s === 'English', `${f}: "${s}"`);
});
test('the app knows every status, and asks about every item', () => {
  const m = read('core/src/main/kotlin/Models.kt'), block = m.slice(m.indexOf('enum class Status'), m.indexOf('val isClosed')); assert.deepEqual([...block.matchAll(/\b[A-Z_]{4,}\b/g)].map(String), [...STATUSES]);
  assert.deepEqual(Object.keys(food().items), Object.keys(KIND_OF));
});
test('the reasons are the ones that the server takes, and each has its words', () => {
  const steps = read('core/src/main/kotlin/Steps.kt'), listed = (name: string) => [...steps.match(new RegExp(`val ${name} = listOf\\((.*)\\)`))![1]!.matchAll(/"([^"]+)"/g)].map((m) => m[1]!);
  assert.deepEqual(listed('REFUSE_REASONS'), [...REFUSE_REASONS]); assert.deepEqual(listed('CLOSE_REASONS'), [...CLOSE_REASONS]);
  for (const x of REFUSE_REASONS) assert.ok(en[`arrival.reasons.${x}`], x); for (const x of CLOSE_REASONS) assert.ok(en[`closing.reasons.${x}`], x);
  assert.equal(en['arrival.at.code'], 'The food arrived at {1}.'); assert.equal(en['named.stated'], '{1} stated that the food arrived at {2}.');
});
test('no temperature limit is written in Kotlin', () => { for (const { f, text } of kotlin) assert.doesNotMatch(text, /maxC|minC|maxMinutesOut|maxAgeHours/, f); });
test('the sample is one file that asks nobody for anything', async () => { const js = await sample(false); assert.match(js, /globalThis/); assert.doesNotMatch(js, /\bfetch\(|XMLHttpRequest|require\("node:/); });
