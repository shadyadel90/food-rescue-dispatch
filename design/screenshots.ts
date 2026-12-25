import { mkdirSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { chromium, type Page } from 'playwright-core';
import { Gateway, MemoryQuotaStore, MockProvider } from '@frd/ai';
import { page as demoPage } from '../apps/demo/build.ts';
import { createApp, sampleOffers, seedDemo } from '../apps/api/src/index.ts';
import { files } from '../apps/web/build.ts';
import { freshDb } from '../packages/db/test/helpers.ts';

/** npm run screenshots   Photographs the running web app and the demo page into docs/design/screenshots, on the real API with sample data. */
const out = new URL('../docs/design/screenshots/', import.meta.url).pathname, NOON = Date.parse('2026-12-23T14:00:00Z'), began = Date.now(), now = () => NOON + Date.now() - began, secret = 's'.repeat(40);
const db = await freshDb(), demo = await seedDemo(db.owner, 'pw'); await sampleOffers({ owner: db.owner, pools: db, demo, secret, now: now() });
const gateway = new Gateway({ providers: [new MockProvider()], cache: null, clock: now, quota: new MemoryQuotaStore({ maxCallsPerDay: 0, maxMicroUsdPerDay: 0 }) });
const app = createApp({ pools: db, secret, now, gateway, web: await files() }); await new Promise<void>((ok) => { app.listen(0, '127.0.0.1', ok); }); const base = `http://127.0.0.1:${(app.address() as AddressInfo).port}`;
const local = process.env['CHROMIUM_PATH'], bundled = local ? null : (await import('@sparticuz/chromium')).default;
const browser = await chromium.launch({ executablePath: local ?? (await bundled!.executablePath()), args: bundled?.args ?? [], headless: true });
const DESK = { width: 1280, height: 800 }, PHONE = { width: 390, height: 844 }, only = process.argv[2] ? new RegExp(process.argv[2]) : /./;
type Lang = 'ar' | 'en'; type Shot = [name: string, alt: string, lang: Lang, phone: boolean, go: (p: Page) => Promise<unknown>, dark?: boolean];
const act = (p: Page, name: string) => p.click(`[data-act="${name}"]`);
const into = (branch: string, login: string, then: (p: Page) => Promise<unknown> = async () => {}) => async (p: Page) => { await p.goto(base); await p.fill('#branch', branch); await p.fill('#login', login); await p.fill('#password', 'pw'); await p.click('#sign button'); await p.waitForSelector('.app, .wait'); await then(p); };
const first = (status: string, cc: string, item = '') => async (p: Page) => { const id = (await db.owner.query<{ id: string }>('SELECT id FROM offers WHERE country_code = $1 AND status = $2 AND state::text LIKE $3 ORDER BY created_at DESC LIMIT 1', [cc, status, `%${item}%`])).rows[0]!.id; await p.evaluate((x) => { location.hash = x; }, id); await p.waitForSelector('#picked'); };
const site = (view: string) => async (p: Page) => { await p.route('**/*', (r) => r.fulfill({ contentType: 'text/html', body: html })); await p.goto('http://demo.test/'); await p.waitForSelector('#main h1'); await p.evaluate((v) => { location.hash = v; }, view); await p.waitForFunction((v) => document.body.dataset['view'] === v, view); };
const html = await demoPage();
const hold = (body: object | null) => async (p: Page) => { await p.route('**/v1/offers?*', async (r) => { if (body === null) await new Promise(() => {}); else await r.fulfill({ status: 'error' in body ? 500 : 200, headers: { 'x-trace-id': '4bf92f3577b34da6a3ce929d0e0e4736' }, contentType: 'application/json', body: JSON.stringify(body) }); }); };
const none = { offers: [], next: null, now: new Date(NOON).toISOString() };
const SHOTS: Shot[] = [
  ['website-desktop-en', 'The website on a desktop, in English', 'en', false, site('home')], ['website-desktop-ar', 'The website on a desktop, in Arabic', 'ar', false, site('home')], ['website-phone-en', 'The website on a phone, in English', 'en', true, site('home')], ['website-phone-ar', 'The website on a phone, in Arabic', 'ar', true, site('home')],
  ['dashboard-desktop-en', 'The dispatcher’s desk with an offer to approve', 'en', false, into('london', 'dispatcher-gb', first('IN_REVIEW', 'GB', ''))], ['dashboard-desktop-ar', 'The dispatcher’s desk in Arabic', 'ar', false, into('alexandria', 'dispatcher-eg', first('IN_REVIEW', 'EG'))], ['dashboard-desktop-en-dark', 'The dispatcher’s desk in dark colours', 'en', false, into('london', 'dispatcher-gb', first('ON_HOLD', 'GB')), true], ['dashboard-phone-ar', 'The dispatcher’s list on a phone, in Arabic', 'ar', true, into('alexandria', 'dispatcher-eg')],
  ['flow-1-facts-en', 'A donor checks what was understood, one question at a time', 'en', true, into('london', 'donor-gb', first('NEEDS_INFO', 'GB'))], ['flow-1-facts-ar', 'The same step in Arabic', 'ar', true, into('alexandria', 'donor-eg', first('NEEDS_INFO', 'EG'))], ['flow-2-blocked-en', 'An offer that the rules block, with the reason', 'en', true, into('london', 'dispatcher-gb', first('BLOCKED', 'GB'))], ['flow-3-charity-ar', 'A charity accepts', 'ar', true, into('alexandria', 'charity-eg', first('OFFERED', 'EG'))],
  ['flow-4-handover-en', 'A volunteer at the donor’s door', 'en', true, into('london', 'volunteer-gb', async (p) => { const id = (await db.owner.query<{ id: string }>("SELECT id FROM offers WHERE country_code = 'GB' AND status = 'CLAIMED' LIMIT 1")).rows[0]!.id; await p.evaluate((x) => { location.hash = x; }, id); await p.waitForSelector('#picked, .error'); })], ['flow-5-code-ar', 'The donor reads out the code', 'ar', true, into('alexandria', 'donor-eg', async (p) => { await first('CLAIMED', 'EG')(p); await p.waitForSelector('.phone output:not(:empty)'); })],
  ['admin-people-en', 'An admin manages people', 'en', false, into('london', 'admin-gb', async (p) => { await p.click('.tabs a[href="#people"]'); await p.click('.slip:has-text("volunteer 2")'); await p.waitForSelector('#person'); })], ['admin-branch-ar', 'An admin manages a branch, in Arabic', 'ar', false, into('alexandria', 'admin-eg', async (p) => { await p.click('.tabs a[href="#branches"]'); await p.click('.slip'); await p.waitForSelector('#branch'); })],
  ['state-loading-en', 'Loading', 'en', true, async (p) => { await hold(null)(p); await into('london', 'charity-gb')(p); }], ['state-empty-en', 'Nothing to do', 'en', true, async (p) => { await hold(none)(p); await into('london', 'charity-gb', (x) => x.waitForSelector('.none'))(p); }], ['state-error-ar', 'The offers did not load', 'ar', true, async (p) => { await hold({ error: 'internal' })(p); await into('alexandria', 'charity-eg', (x) => x.waitForSelector('[data-act=retry]'))(p); }],
  ['state-offline-en', 'No connection, with one offer waiting to be sent', 'en', true, into('london', 'donor-gb', async (p) => { await p.context().setOffline(true); await p.waitForSelector('#net:not([hidden])'); await p.fill('#message', '30 plain rolls, baked at 6 this morning, wrapped'); await act(p, 'submit'); await p.waitForSelector('.queued'); await p.evaluate(() => { scrollTo(0, 0); (document.activeElement as HTMLElement)?.blur(); }); })],
];
mkdirSync(out, { recursive: true }); // the iPhone pictures in the same folder come from a Mac, so nothing is cleared here
for (const [name, , lang, phone, go, dark] of SHOTS.filter(([n]) => only.test(n))) {
  const ctx = await browser.newContext({ viewport: phone ? PHONE : DESK, deviceScaleFactor: 2, locale: lang === 'ar' ? 'ar-EG' : 'en-GB', reducedMotion: 'reduce', colorScheme: dark ? 'dark' : 'light' }), p = await ctx.newPage(); p.setDefaultTimeout(10_000);
  await p.addInitScript((l) => { try { localStorage.setItem('frd.lang', l); } catch { /* the demo page has no storage */ } }, lang);
  await go(p); if (await p.getAttribute('html', 'lang') !== lang) await p.click(`[data-act="lang"][data-arg="${lang}"]`); await p.evaluate(() => document.fonts.ready.then(() => undefined));
  await p.mouse.move(0, 0); if (!name.startsWith('flow')) await p.evaluate(() => scrollTo(0, 0));
  const png = await p.screenshot(), t = await browser.newPage(); // the browser also turns the picture into WebP, so no other tool is needed
  const webp = await t.evaluate(async (b64) => { const i = new Image(); i.src = `data:image/png;base64,${b64}`; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; c.getContext('2d')!.drawImage(i, 0, 0); return c.toDataURL('image/webp', 0.86).split(',')[1]!; }, png.toString('base64'));
  writeFileSync(`${out}${name}.webp`, Buffer.from(webp, 'base64')); await t.close(); await ctx.close();
}
if (!process.argv[2]) writeFileSync(`${out}README.md`, `# Screenshots\n\nTaken from the running web app and website by \`npm run screenshots\`, on invented sample data, 23 December 2026.\n\n${SHOTS.map(([n, alt]) => `## ${alt}\n\n![${alt}](${n}.webp)\n`).join('\n')}`);
console.log(`Wrote ${SHOTS.filter(([n]) => only.test(n)).length} screenshots`); await browser.close(); app.closeAllConnections(); app.close(); await db.close();
