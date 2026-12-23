import { mkdirSync, writeFileSync } from 'node:fs';
import { Gateway, MemoryQuotaStore } from '@frd/ai';
import { gatewayFromEnv } from '@frd/ai/node';
import { runEvals, toMarkdown } from './suite.ts';

const env = { ...process.env, FRD_MAX_CALLS_PER_DAY: '1000', FRD_MAX_MICRO_USD_PER_DAY: process.env['FRD_EVAL_MAX_MICRO_USD'] ?? '2000000' };
const report = await runEvals(gatewayFromEnv(env, { cache: null }), new Date().toISOString(), (p) => new Gateway({ providers: [p], cache: null, quota: new MemoryQuotaStore({ maxCallsPerDay: 1000, maxMicroUsdPerDay: 10_000_000 }) }));
mkdirSync('evals/results', { recursive: true });
const name = report.reader.mode === 'mock' ? 'stub' : `live-${report.reader.providers.join('-')}`;
writeFileSync(`evals/results/${name}.json`, `${JSON.stringify(report, null, 1)}\n`); writeFileSync(`evals/results/${name}.md`, toMarkdown(report));
console.log(toMarkdown(report));
const blocked = [...report.metrics.all, report.dishonest.truthful].filter((m) => m.blocks && !m.pass);
if (report.unread > 0) { console.error(`${report.unread} cases had no reading`); process.exitCode = 1; }
if (blocked.length > 0 || report.injection.some((x) => x.with !== x.without)) { console.error('A release-blocking metric was not met'); process.exitCode = 1; }
