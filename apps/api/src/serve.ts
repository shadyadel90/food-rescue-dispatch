import { gatewayFromEnv, limitsFromEnv } from '@frd/ai/node';
import { poolFor } from '@frd/db';
import { jsonLog, pushFromEnv } from '@frd/platform';
import { createApp } from './app.ts';
import { webFrom } from './web.ts';

const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/;
/** The API as a service. It needs a database that setup.ts has prepared, and it never holds the owner's login. */
const env = (k: string): string => { const v = process.env[k]; if (!v) throw new Error(`Set ${k}`); return v; };
const host = process.env['HOST'] || '127.0.0.1', address = process.env['FRD_PUBLIC_URL'] || process.env['RENDER_EXTERNAL_URL'] || null, https = address !== null && /^https:\/\/[^/]/.test(address);
// Render sets RENDER_EXTERNAL_URL itself, so there is nothing to type there. Passwords must not cross a network in clear text. Only an address on this machine may do without https.
if (!https && (address === null ? !LOCAL.test(`http://${host}`) : !LOCAL.test(address))) throw new Error('Set FRD_PUBLIC_URL to the https address that people open. HOST or FRD_PUBLIC_URL points outside this machine without https.');
const log = jsonLog(), url = env('FRD_DATABASE_URL'), gateway = gatewayFromEnv();
const pools = { app: poolFor(url, 'frd_app'), rules: poolFor(url, 'frd_rules'), ai: poolFor(url, 'frd_ai'), timer: poolFor(url, 'frd_timer') };
for (const p of Object.values(pools)) p.on('error', (error) => log('database connection lost', { error })); // without a listener this would end the process
const app = createApp({ pools, secret: env('FRD_SECRET'), gateway, limits: limitsFromEnv(), https, simulatedCosts: () => gateway.providerIds[0] === 'mock', log, push: pushFromEnv(process.env), web: webFrom(new URL('../../web/dist/', import.meta.url)) });
const port = Number(process.env['PORT'] ?? 8787);
app.listen(port, host, () => { log('listening', { port, reader: gateway.providerIds }); void app.start(); });

let stopping = false;
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => {
  if (stopping) return;
  stopping = true; 
  const quiet = app.stop();
  // Requests already under way finish first.
  app.close(() => { void quiet.then(() => Promise.all(Object.values(pools).map((p) => p.end()))).then(() => { log('stopped'); process.exit(0); }); });
  app.closeIdleConnections(); setTimeout(() => process.exit(1), 10_000).unref();
});
