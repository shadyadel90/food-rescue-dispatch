import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

/** Starts everything in containers. The first run makes the passwords, which stay in .env on this machine. */
const file = '.env', pass = () => randomBytes(24).toString('hex');
const old = existsSync(file) ? readFileSync(file, 'utf8') : '', has = (k: string) => new RegExp(`^${k}=.`, 'm').test(old);
const more = ['FRD_OWNER_PASSWORD', 'FRD_LOGIN_PASSWORD', 'FRD_SECRET', 'FRD_DEMO_PASSWORD'].filter((k) => !has(k)).map((k) => `${k}=${k === 'FRD_DEMO_PASSWORD' ? randomBytes(6).toString('hex') : pass()}`);
if (more.length > 0) writeFileSync(file, `${old && !old.endsWith('\n') ? `${old}\n` : old}${more.join('\n')}\n`, { mode: 0o600 });
const r = spawnSync('docker', ['compose', 'up', ...(process.argv.includes('--no-build') ? [] : ['--build']), '--wait', ...process.argv.slice(2)], { stdio: 'inherit' });
if (r.status !== 0) process.exit(r.status ?? 1);
const value = (k: string) => new RegExp(`^${k}=(.*)$`, 'm').exec(readFileSync(file, 'utf8'))?.[1] ?? '';
console.log(`\nReady on http://127.0.0.1:${value('PORT') || 8787}\nBranch alexandria: donor-eg, dispatcher-eg, dispatcher2-eg, charity-eg, volunteer-eg, admin-eg. Alexandria has more places: restaurant-eg, hotel-eg and caterer-eg give food, kitchen-eg, fridge-eg and distributor-eg take it. London, berlin and austin have the same with -gb, -de and -us. Leeds has them with -gb2 and belongs to the organisation of alexandria, and admin-eg sees both in the overview.\nPassword: ${value('FRD_DEMO_PASSWORD')}\nStop it with: docker compose down. Add -v to delete the data too.`);
