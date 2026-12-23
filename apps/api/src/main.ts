import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { gatewayFromEnv, limitsFromEnv } from '@frd/ai/node';
import { migrate, poolFor } from '@frd/db';
import { createApp, seedDemo } from './index.ts';

/** Local development only. It creates demo people with a password that it prints. */
const url = process.env['FRD_ADMIN_DATABASE_URL'];
if (!url) throw new Error('Run it with: npm run api:dev');
await migrate(url);
const owner = new pg.Pool({ connectionString: url, max: 2 });
const password = randomBytes(9).toString('base64url');
const demo = await seedDemo(owner, password);
await owner.end();
const gateway = gatewayFromEnv(), mode = gateway.providerIds;
const app = createApp({ pools: { app: poolFor(url, 'frd_app'), rules: poolFor(url, 'frd_rules'), ai: poolFor(url, 'frd_ai'), timer: poolFor(url, 'frd_timer') }, secret: randomBytes(32).toString('hex'), gateway, limits: limitsFromEnv(), simulatedCosts: () => mode[0] === 'mock' });
setInterval(() => { app.sweep().catch((e: unknown) => console.error('The timer failed', e)); }, 30_000).unref();
const port = Number(process.env['PORT'] ?? 8787);
app.listen(port, '127.0.0.1', () => { console.log(`API on http://127.0.0.1:${port}, reader: ${mode.join(', then ')}\nDemo password: ${password}\nLogins: donor-eg, dispatcher-eg, volunteer-eg, charity-eg, admin-eg, and the same with -gb and -us\n${JSON.stringify(demo, null, 2)}`); });
