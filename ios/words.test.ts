import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { ALLERGENS, FILLINGS, ITEM_CODES, STATUSES, UNITS } from '@frd/domain';
import { table, wordsFile } from './words.ts';

const root = new URL('./', import.meta.url), read = (f: string) => readFileSync(new URL(f, root), 'utf8');
const swift = readdirSync(new URL('FoodRescueKit/Sources/', root), { recursive: true }).map(String).filter((f) => f.endsWith('.swift')).map((f) => ({ f, text: read(`FoodRescueKit/Sources/${f}`) }));
const en = table('en'), ar = table('ar');

test('the words of the iPhone app are the words of the web app, in both languages', () => {
  assert.equal(read('FoodRescueKit/Sources/FoodRescueCore/Resources/words.json'), wordsFile(), 'Run npm run ios:words'); assert.deepEqual(Object.keys(en), Object.keys(ar));
  for (const [k, v] of Object.entries(en)) { assert.doesNotMatch(v, /undefined|\[object|=>/, k); assert.deepEqual([...ar[k]!.matchAll(/\{\d\}/g)].map(String).sort(), [...v.matchAll(/\{\d\}/g)].map(String).sort(), k); }
});
test('every word that a screen asks for exists', () => {
  let asked = 0;
  for (const { f, text } of swift) for (const [, key] of text.matchAll(/\b(?:w|words)(?:\.has)?\("((?:[^"\\]|\\\([^)]*\)+)*)"/g)) {
    asked++; const parts = key!.split(/\\\(.*?\)+(?=\.|$)/), dynamic = parts.length > 1;
    const known = dynamic ? Object.keys(en).some((k) => k.startsWith(parts[0]!) && k.endsWith(parts.at(-1)!)) : key! in en;
    assert.ok(known || key === '', `${f}: "${key}"`);
  }
  assert.ok(asked > 100, String(asked)); assert.ok(swift.some(({ text }) => text.includes('.wait("waits.donor")')));
  for (const { f, text } of swift) for (const [, key] of text.matchAll(/\.wait\("([^"]+)"\)/g)) assert.ok(key! in en, `${f}: "${key}"`);
});
/** The iPhone form has no place yet for a temperature or a milk question, so it offers baked goods, and what the service took before December 2026. */
const NOT_ON_IPHONE = ['rice_dish', 'soup', 'vegetables', 'fruit', 'cut_produce', 'milk', 'yogurt', 'cheese', 'tinned_food', 'dry_food', 'portion', 'crate'];
const onIphone = (codes: readonly string[]) => codes.filter((c) => !NOT_ON_IPHONE.includes(c));
test('the lists of codes in Swift are the lists of the rules', () => {
  const form = swift.find(({ f }) => f.endsWith('FactsForm.swift'))!.text, listed = (name: string) => [...form.match(new RegExp(`static let ${name} = \\[(.*)\\]`))![1]!.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(listed('items'), onIphone(ITEM_CODES)); assert.deepEqual(listed('units'), onIphone(UNITS)); assert.deepEqual(listed('fillings'), [...FILLINGS]); assert.deepEqual(listed('allergens'), [...ALLERGENS]);
  const models = swift.find(({ f }) => f.endsWith('Models.swift'))!.text, block = models.slice(models.indexOf('enum Status'), models.indexOf('isClosed')); assert.deepEqual([...block.matchAll(/"([A-Z_]+)"/g)].map((m) => m[1]), [...STATUSES]);
});
test('no screen has a sentence written into it, so nothing stays in English on an Arabic phone', () => {
  for (const { f, text } of swift.filter((x) => x.f.includes('FoodRescueUI'))) for (const [, s] of text.matchAll(/(?:Text|Button|Label|Toggle|TextField|Section|navigationTitle)\("([^"\\]*[A-Za-z]{2,}[^"\\]*)"/g)) assert.fail(`${f}: "${s}"`);
});
