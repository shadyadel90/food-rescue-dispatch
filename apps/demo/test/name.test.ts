import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { STRINGS } from '../../../packages/ui/src/strings.ts';

test('people read one name in each language, and the old names are gone from every page', () => {
  assert.equal(STRINGS.en.name, 'Stillwarm'); assert.equal(STRINGS.ar.name, 'Stillwarm');
  const root = new URL('../../../', import.meta.url), under = (d: string) => readdirSync(new URL(d, root), { recursive: true }).map((f) => `${d}${f}`);
  const seen = [...under('apps/'), ...under('packages/ui/src/'), ...under('ios/'), 'README.md'].filter((f) => /\.(ts|html|css|swift|md|xcstrings)$/.test(f) && !/node_modules|dist\/|\.build|name\.test/.test(f));
  assert.ok(seen.length > 30); for (const f of seen) assert.doesNotMatch(readFileSync(new URL(f, root), 'utf8'), /Food Rescue|إنقاذ الطعام/, f);
});
