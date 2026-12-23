import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FILE, fixtures, shape, type Fixture } from '../../../ios/fixtures.ts';
import { freshDb, type Db } from '../../../packages/db/test/helpers.ts';

/** The Swift tests cannot run here, so this keeps the answers they decode the same as the answers of the real API. */
let db: Db; before(async () => { db = await freshDb(); }); after(() => db.close());
test('the answers that the iPhone app is tested with still have the shape the API sends', async () => {
  const kept = JSON.parse(readFileSync(FILE, 'utf8')) as Fixture[], now = await fixtures(db), a = [...shape(kept)].sort(), b = [...shape(now)].sort();
  assert.ok(a.length > 100); assert.deepEqual(a, b, 'Run npm run ios:fixtures, and change Models.swift if a field is new or gone');
});
