import test from 'node:test';
import assert from 'node:assert/strict';
import { importsIn, isAllowedInDomain, violations } from './check-boundaries.ts';
test('the domain package is pure', () => assert.deepEqual(violations('packages/domain/src'), []));
test('the check would catch an AI import, a dynamic import, a Node import and a fetch', () => {
  for (const s of ["import { x } from '@frd/ai';", "const a = await import('../../ai/src/index.ts');", "import fs from 'node:fs';", "await fetch('https://x')"])
    assert.ok(importsIn(s).some((i) => !isAllowedInDomain(i)), s);
});
