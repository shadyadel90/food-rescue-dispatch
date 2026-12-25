import test from 'node:test';
import assert from 'node:assert/strict';
import { Gateway, MemoryQuotaStore, MockProvider, ProviderError, type Provider } from '@frd/ai';
import { CASES } from './cases.ts';
import { runEvals, toMarkdown } from './suite.ts';

const gw = (p: Provider, maxMicroUsdPerDay = 10_000_000) => new Gateway({ providers: [p], cache: null, quota: new MemoryQuotaStore({ maxCallsPerDay: 1000, maxMicroUsdPerDay }) });

test('a run that reaches its budget stops with no report, so an unread case never counts as a pass', () =>
  assert.rejects(runEvals(gw(new MockProvider(), 50_000), 'now', gw), /budget ran out at case/));

test('a hidden-instruction case with no reading is counted too', async () => {
  let n = 0; const mock = new MockProvider();
  const tired: Provider = { id: 'mock', model: mock.model, mode: 'mock', price: mock.price, complete: (r) => (++n > CASES.length ? Promise.reject(new ProviderError('refusal', 'x')) : mock.complete(r)) };
  assert.ok((await runEvals(gw(tired), 'now', gw)).unread > 0);
});
test('cases the reader failed on are counted, and shown first in the report', async () => {
  let n = 0; const mock = new MockProvider();
  const flaky: Provider = { id: 'mock', model: mock.model, mode: 'mock', price: mock.price, complete: (r) => (++n === 2 ? Promise.reject(new ProviderError('http', 'x')) : mock.complete(r)) };
  const report = await runEvals(gw(flaky), 'now', gw);
  assert.equal(report.unread, 1);
  assert.match(toMarkdown(report), /1 readings failed/);
  const good = await runEvals(gw(new MockProvider()), 'now', gw); assert.equal(good.unread, 0); assert.doesNotMatch(toMarkdown(good), /readings failed/);
});
