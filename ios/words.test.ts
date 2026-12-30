import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { ALLERGENS, CLOSE_REASONS, factsNeeded, FILLINGS, FOOD_KINDS, ITEM_CODES, KEPT_AS, KIND_OF, packForCountry, REFUSE_REASONS, STATUSES, UNITS, type LineFacts } from '@frd/domain';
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
test('the lists of codes in Swift are the lists of the rules', () => {
  const food = swift.find(({ f }) => f.endsWith('Food.swift'))!.text, listed = (name: string) => [...food.match(new RegExp(`static let ${name}(?:: [^=]*)? = \\[(.*)\\]`))![1]!.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(listed('units'), [...UNITS]); assert.deepEqual(listed('fillings'), [...FILLINGS]); assert.deepEqual(listed('allergens'), [...ALLERGENS]); assert.deepEqual(listed('keptAs'), [...KEPT_AS]);
  // Every food, in the kind that the rules put it in. `dryBakery` in Swift is "dry_bakery" in the rules.
  const code = Object.fromEntries([...food.slice(food.indexOf('enum FoodKind'), food.indexOf('enum Food {')).match(/case (.*)/)![1]!.matchAll(/(\w+)(?: = "(\w+)")?/g)].map((m) => [m[1]!, m[2] ?? m[1]!]));
  const kinds = [...food.matchAll(/^ +\(\.(\w+), \[(.*)\]\),$/gm)].map((m) => [code[m[1]!], [...m[2]!.matchAll(/"([^"]+)"/g)].map((x) => x[1]!)] as const);
  assert.deepEqual(kinds.map(([k]) => k), [...FOOD_KINDS]); assert.deepEqual(kinds.flatMap(([, xs]) => xs), [...ITEM_CODES]);
  for (const [k, xs] of kinds) for (const x of xs) assert.equal(KIND_OF[x as keyof typeof KIND_OF], k, x);
  const models = swift.find(({ f }) => f.endsWith('Models.swift'))!.text, block = models.slice(models.indexOf('enum Status'), models.indexOf('isClosed')); assert.deepEqual([...block.matchAll(/"([A-Z_]+)"/g)].map((m) => m[1]), [...STATUSES]);
});
test('the reasons are the ones that the server takes, and each has its words', () => {
  const steps = read('FoodRescueKit/Sources/FoodRescueCore/Steps.swift'), listed = (name: string) => [...steps.match(new RegExp(`static let ${name} = \\[(.*)\\]`))![1]!.matchAll(/"([^"]+)"/g)].map((m) => m[1]!);
  assert.deepEqual(listed('refuse'), [...REFUSE_REASONS]); assert.deepEqual(listed('close'), [...CLOSE_REASONS]);
  for (const x of REFUSE_REASONS) assert.ok(en[`arrival.reasons.${x}`], x); for (const x of CLOSE_REASONS) assert.ok(en[`closing.reasons.${x}`], x);
  assert.equal(en['arrival.at.code'], 'The food arrived at {1}.'); assert.equal(en['named.stated'], '{1} stated that the food arrived at {2}.');
  for (const [, key] of steps.matchAll(/missing\("([^"]+)"\)/g)) assert.ok(key! in en, key);
});
test('the phone asks about the temperature for exactly the foods that the rules want it for', () => {
  const food = swift.find(({ f }) => f.endsWith('Food.swift'))!.text, measured = [...food.match(/static let measured: Set<FoodKind> = \[(.*)\]/)![1]!.matchAll(/\.(\w+)/g)].map((m) => m[1]!.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`));
  for (const country of ['EG', 'GB', 'DE', 'US']) {
    const pack = packForCountry(country); assert.deepEqual([...pack.riskyFillings], [...FILLINGS]); // the phone treats every filling as one that has to stay cold
    for (const itemCode of ITEM_CODES) assert.equal(factsNeeded({ itemCode, fillings: [], needsChilling: false } as Pick<LineFacts, 'itemCode' | 'fillings' | 'needsChilling'>, pack).includes('tempC'), measured.includes(KIND_OF[itemCode]), `${country} ${itemCode}`);
  }
});
test('no screen has a sentence written into it, so nothing stays in English on an Arabic phone', () => {
  for (const { f, text } of swift.filter((x) => x.f.includes('FoodRescueUI'))) for (const [, s] of text.matchAll(/(?:Text|Button|Label|Toggle|TextField|Section|navigationTitle)\("([^"\\]*[A-Za-z]{2,}[^"\\]*)"/g)) assert.fail(`${f}: "${s}"`);
});
