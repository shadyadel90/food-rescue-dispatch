import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG, describeResult, describeWarning } from '../src/index.ts';
test('Arabic and English cover the same keys', () => {
  for (const k of Object.keys(CATALOG.en) as (keyof typeof CATALOG.en)[]) assert.deepEqual(Object.keys(CATALOG.ar[k]).sort(), Object.keys(CATALOG.en[k]).sort(), k);
});
test('reasons read as sentences in both languages', () => {
  assert.equal(describeResult({ reason: 'too_old', params: { hours: 30, limit: 24 } }, 'en'), '30 hours old at drop-off. The limit is 24');
  assert.equal(describeResult({ reason: 'too_old', params: { hours: 30, limit: 24 } }, 'ar'), 'عمره ٣٠ ساعة وقت التسليم، والحد ٢٤');
  assert.equal(describeWarning({ code: 'quantity_conflict', params: { voice: 20, photo: 8 } }, 'en'), 'The message says 20, the photo shows 8');
});
