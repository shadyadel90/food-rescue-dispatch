import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../../../scripts/load.ts';

test('the load check takes runs to the end on the real server, at any hour, and counts every answer', async () => {
  const r = await load({ people: 8, runs: 2, seconds: 1 });
  assert.deepEqual(r.errors, {}); assert.equal(r.finished, 2);
  const n = Object.fromEntries(r.rows.map((x) => [x.what, x.n])); assert.deepEqual(n, { 'Sign in, ten at once': 8, 'Open list': 8, Inbox: 8, 'Make an offer': 2, 'One step of a run': 14, 'Read a code': 4 });
  await assert.rejects(load({ people: 4, runs: 2, seconds: 1 }), /four people/);
});
