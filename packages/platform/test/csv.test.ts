import test from 'node:test';
import assert from 'node:assert/strict';
import { csvCell, csvFile } from '../src/index.ts';

test('text that a spreadsheet would run as a formula is kept as text', () => {
  for (const bad of ['=1+1', '+1', '-1', '@SUM(A1)', '\t=1', '\r=1', '  =HYPERLINK("http://x")', '＝1+1']) assert.match(csvCell(bad), /^"?'/, JSON.stringify(bad));
});
test('numbers stay numbers, also below zero', () => { assert.equal(csvCell(-5), '-5'); assert.equal(csvCell(0), '0'); assert.equal(csvCell(null), ''); });
test('quotes, commas and lines are wrapped, and Arabic survives', () => {
  assert.equal(csvCell('a "b", c'), '"a ""b"", c"'); assert.equal(csvCell('a\nb'), '"a\nb"');
  assert.equal(csvFile(['item', 'n'], [['فينو', 40]]), '\uFEFFitem,n\r\nفينو,40\r\n');
});
