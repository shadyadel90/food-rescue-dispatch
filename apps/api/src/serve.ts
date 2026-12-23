import { gatewayFromEnv, limitsFromEnv } from '@frd/ai/node';
import { poolFor } from '@frd/db';
import { jsonLog } from '@frd/platform';
import { createApp } from './app.ts';
import { webFrom } from './web.ts';

/** The API as a service. It needs a database that setup.ts has prepared, and it never holds the owner's login. */
const env = (k: string): string => { const v = process.env[k]; if (!v) throw new Error(`Set ${k}`); return v; };
const log = jsonLog(), url = env('FRD_DATABASE_URL'), gateway = gatewayFromEnv();
const pools = { app: poolFor(url, 'frd_app'), rules: poolFor(url, 'frd_rules'), ai: poolFor(url, 'frd_ai'), timer: poolFor(url, 'frd_timer') };
for (const p of Object.values(pools)) p.on('error', (error) => log('database connection lost', { error })); // without a listener this would end the process
const app = createApp({ pools, secret: env('FRD_SECRET'), gateway, limits: limitsFromEnv(), simulatedCosts: () => gateway.providerIds[0] === 'mock', log, web: webFrom(new URL('../../web/dist/', import.meta.url)) });
const timer = setInterval(() => { app.sweep().then((moved) => { if (moved > 0) log('timer', { moved }); }, (error: unknown) => log('timer failed', { error })); }, 30_000);
const port = Number(process.env['PORT'] ?? 8787);
app.listen(port, process.env['HOST'] ?? '127.0.0.1', () => log('listening', { port, reader: gateway.providerIds }));

let stopping = false;
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => {
  if (stopping) return;
  stopping = true; clearInterval(timer);
  // Requests already under way finish first.
  app.close(() => { void Promise.all(Object.values(pools).map((p) => p.end())).then(() => { log('stopped'); process.exit(0); }); });
  app.closeIdleConnections(); setTimeout(() => process.exit(1), 10_000).unref();
});
