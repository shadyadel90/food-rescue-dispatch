import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { gatewayFromEnv, limitsFromEnv } from '@frd/ai/node';
import { migrate, poolFor } from '@frd/db';
import { files } from '../../web/build.ts';
import { createApp, sampleOffers, seedDemo } from './index.ts';

/** Local use only, on a database that is deleted afterwards. It makes demo people and offers, and prints the password.
 *  The clock starts at 14:00 UTC, when Alexandria, Berlin, London and Austin are all at work. FRD_REAL_CLOCK=1 turns that off. */
const url = process.env['FRD_ADMIN_DATABASE_URL'];
if (!url) throw new Error('Run it with: npm run app');
await migrate(url);
const owner = new pg.Pool({ connectionString: url, max: 2 });
const password = randomBytes(9).toString('base64url');
const demo = await seedDemo(owner, password);
const began = Date.now(), start = process.env['FRD_REAL_CLOCK'] ? began : Date.parse(`${new Date(began).toISOString().slice(0, 10)}T14:00:00Z`), now = () => start + (Date.now() - began);
const pools = { app: poolFor(url, 'frd_app'), rules: poolFor(url, 'frd_rules'), ai: poolFor(url, 'frd_ai'), timer: poolFor(url, 'frd_timer') }, secret = randomBytes(32).toString('hex');
await sampleOffers({ owner, pools, demo, secret, now: now() });
await owner.end();
const gateway = gatewayFromEnv(), mode = gateway.providerIds;
const app = createApp({ web: await files(), pools, secret, now, gateway, limits: limitsFromEnv(), simulatedCosts: () => mode[0] === 'mock' });
setInterval(() => { app.sweep().catch((e: unknown) => console.error('The timer failed', e)); }, 30_000).unref();
const port = Number(process.env['PORT'] ?? 8787);
app.listen(port, '127.0.0.1', () => { console.log(`
Open http://127.0.0.1:${port}   Password for everyone: ${password}

Branch      Logins
alexandria  donor-eg, dispatcher-eg, dispatcher2-eg, charity-eg, volunteer-eg, admin-eg
london      the same with -gb
berlin      the same with -de
austin      the same with -us
leeds       the same with -gb2. It belongs to the organisation of alexandria, and admin-eg sees both in the overview

Reader: ${mode.join(', then ')}. The clock starts at 14:00 UTC. Ctrl+C stops it and deletes the data.`); });
