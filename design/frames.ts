import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { chromium, type Page } from 'playwright-core';
import { page as build } from '../apps/demo/build.ts';
import { NAME } from '../packages/ui/src/strings.ts';
import { foundations, FOUNDATIONS_CSS } from './foundations.ts';
import { iphone, IPHONE_CSS } from './iphone.ts';

/**
 * Draws the design frames from the built page, so a frame can never show something the app does not do.
 *   design/dist/design-frames/  one self-contained HTML file a frame, no script, with index.md and index.json
 *   design/dist/canvas/         the same frames for the Design canvas
 */
type Lang = 'ar' | 'en';
interface Frame { file: string; screen: string; group: Group; lang: Lang; w: number; theme?: 'dark'; go: (p: Page) => Promise<void> }
type Group = 'website' | 'dashboard' | 'walkthrough' | 'rules' | 'iphone' | 'foundations';
const DESK = 1280, PHONE = 390;
const act = (p: Page, name: string, arg?: string) => p.click(`[data-act="${name}"]${arg ? `[data-arg="${arg}"]` : ''}`);
const view = (v: string) => async (p: Page) => { await p.evaluate((h) => { location.hash = h; }, v); await p.waitForFunction((h) => document.body.dataset['view'] === h, v); };

/** What nobody can know gets "Not sure". */
const settle = async (p: Page) => { while (await p.locator('.quiz').count()) await p.locator('.quiz [data-arg$="|unsure"]').click(); };
const place = async (p: Page, city: string) => { await p.click('.another > summary'); await act(p, 'place', city); };

/** Each step continues from the one before it. */
const STEPS: [string, string, (p: Page) => Promise<void>][] = [
  ['1-offer', 'Walkthrough 1, offer arrives', async () => {}],
  ['2-read-back', 'Walkthrough 2, read back', async (p) => { await act(p, 'read'); await act(p, 'fill'); await settle(p); }],
  ['3-check-allow', 'Walkthrough 3, safety check, Allow', (p) => act(p, 'confirm')],
  ['4-dispatcher', 'Walkthrough 4, dispatcher', (p) => act(p, 'send')],
  ['5-charity', 'Walkthrough 5, charity', (p) => act(p, 'approve')],
  ['6-volunteer', 'Walkthrough 6, volunteer', (p) => act(p, 'accept')],
  ['7-handover', 'Walkthrough 7, handover', (p) => act(p, 'claim')],
  ['8-receipt', 'Walkthrough 8, receipt', async (p) => { const code = (await p.textContent('.phone output'))!.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))); await p.fill('#code', code); await p.check('input[name="door.torn"][value="false"]'); await p.check('input[name="door.spoil"][value="false"]'); await act(p, 'handover'); }],
  ['9-done', 'Walkthrough, finished', (p) => act(p, 'receive', 'received')],
];
const upTo = (n: number, city: string) => async (p: Page) => { await view('run')(p); await place(p, city); for (const [, , f] of STEPS.slice(0, n + 1)) await f(p); };
const checked = (city: string, sample: string) => async (p: Page) => { await view('run')(p); await place(p, city); await p.check(`#sample-${sample}`, { force: true }); await act(p, 'read'); await act(p, 'fill'); await settle(p); await act(p, 'confirm'); };
const both = (file: string, screen: string, group: Group, go: Frame['go']): Frame[] => [[DESK, 'desktop'], [PHONE, 'phone']].flatMap(([w, size]) => (['en', 'ar'] as const).map((lang) => ({ file: `${file}-${size}-${lang}`, screen: `${screen}, ${size}`, group, lang, w: w as number, go })));
const FRAMES: Frame[] = [
  ...both('website', 'Website', 'website', view('home')), { file: 'website-desktop-ar-dark', screen: 'Website, desktop, dark', group: 'website', lang: 'ar', w: DESK, theme: 'dark', go: view('home') },
  ...both('dashboard', 'Dashboard', 'dashboard', view('dashboard')), { file: 'dashboard-desktop-en-dark', screen: 'Dashboard, desktop, dark', group: 'dashboard', lang: 'en', w: DESK, theme: 'dark', go: view('dashboard') },
  ...STEPS.map(([k, screen], i): Frame => ({ file: `walkthrough-${k}-desktop-en`, screen: `${screen}, desktop`, group: 'walkthrough', lang: 'en', w: DESK, go: upTo(i, 'GB') })),
  { file: 'walkthrough-3-check-hold-desktop-en', screen: 'Walkthrough 3, safety check, Hold, desktop', group: 'walkthrough', lang: 'en', w: DESK, go: checked('GB', 'best_before') },
  { file: 'walkthrough-3-check-block-desktop-en', screen: 'Walkthrough 3, safety check, Block, desktop', group: 'walkthrough', lang: 'en', w: DESK, go: checked('GB', 'fridge') },
  ...STEPS.map(([k, screen], i): Frame => ({ file: `walkthrough-${k}-phone-ar`, screen: `${screen}, phone`, group: 'walkthrough', lang: 'ar', w: PHONE, go: upTo(i, 'EG') })),
  { file: 'walkthrough-3-check-hold-phone-ar', screen: 'Walkthrough 3, safety check, Hold, phone', group: 'walkthrough', lang: 'ar', w: PHONE, go: checked('EG', 'conflict') },
  { file: 'walkthrough-3-check-block-phone-ar', screen: 'Walkthrough 3, safety check, Block, phone', group: 'walkthrough', lang: 'ar', w: PHONE, go: checked('EG', 'note') },
  { file: 'rules-desktop-en', screen: 'Rule packs, desktop', group: 'rules', lang: 'en', w: DESK, go: view('rules') }, { file: 'rules-phone-ar', screen: 'Rule packs, phone', group: 'rules', lang: 'ar', w: PHONE, go: view('rules') },
  { file: 'results-desktop-en', screen: 'Test results, desktop', group: 'rules', lang: 'en', w: DESK, go: view('results') }, { file: 'results-phone-ar', screen: 'Test results, phone', group: 'rules', lang: 'ar', w: PHONE, go: view('results') },
];

/** Copies what is on screen. What a person set in a control is a property, so it is written back as an attribute. */
const capture = (p: Page): Promise<string> => p.evaluate(() => {
  const box = document.createElement('div');
  for (const id of ['top', 'main', 'foot']) {
    const from = document.getElementById(id)!, to = from.cloneNode(true) as HTMLElement;
    const a = [...from.querySelectorAll('input,select,textarea,details')], b = [...to.querySelectorAll('input,select,textarea,details')];
    a.forEach((el, i) => {
      const out = b[i]!;
      if (el instanceof HTMLInputElement) { out.removeAttribute('checked'); if (el.checked) out.setAttribute('checked', 'checked'); if (el.type === 'text' || el.type === 'range' || !el.type) out.setAttribute('value', el.value); }
      if (el instanceof HTMLSelectElement) [...out.querySelectorAll('option')].forEach((o, k) => { if (k === el.selectedIndex) o.setAttribute('selected', 'selected'); else o.remove(); });
      if (el instanceof HTMLTextAreaElement) out.textContent = el.value;
      if (el instanceof HTMLDetailsElement && el.open) out.setAttribute('open', 'open');
    });
    to.querySelectorAll('.skip').forEach((x) => x.remove());
    to.querySelectorAll('*').forEach((x) => { for (const n of ['data-act', 'data-arg', 'data-f', 'data-skip', 'tabindex', 'autocomplete', 'maxlength', 'inputmode', 'aria-live']) x.removeAttribute(n); if (x.getAttribute('selected') === '') x.removeAttribute('selected'); });
    to.removeAttribute('tabindex'); box.append(to);
  }
  return box.innerHTML;
});

const html = await build();
const style = html.match(/<style>([\s\S]*?)<\/style>/)![1]!.replace(/\bbody \{/g, '.app {');
const fonts = style.match(/@font-face\{[^}]*\}/g)!.join(''), css = `${style.replace(/@font-face\{[^}]*\}/g, '')}\n${FOUNDATIONS_CSS}${IPHONE_CSS}`; // a frame may be read the moment it loads
const wrap = (body: string, f: Pick<Frame, 'lang'>, v: string) => `<div class="app" lang="${f.lang}" dir="${f.lang === 'ar' ? 'rtl' : 'ltr'}" data-view="${v}">${body}</div>`;
const scheme = (f: Pick<Frame, 'theme'>) => `:root{color-scheme:${f.theme ?? 'light'}}body{margin:0}`;

const out = new URL('./dist/', import.meta.url).pathname, plain = `${out}design-frames/`, canvas = `${out}canvas/project/`;
rmSync(out, { recursive: true, force: true }); mkdirSync(plain, { recursive: true }); mkdirSync(canvas, { recursive: true });

const local = process.env['CHROMIUM_PATH'], bundled = local ? null : (await import('@sparticuz/chromium')).default;
const browser = await chromium.launch({ executablePath: local ?? (await bundled!.executablePath()), args: bundled?.args ?? [], headless: true });
const done: { f: Omit<Frame, 'go'>; h: number }[] = [];
async function save(f: Omit<Frame, 'go'>, body: string, v: string): Promise<void> {
  const name = f.file === 'website-desktop-en' ? 'Main' : f.file, inner = wrap(body, f, v);
  const file = `<!DOCTYPE html>\n<html lang="${f.lang}" dir="${f.lang === 'ar' ? 'rtl' : 'ltr'}">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${f.screen}, ${f.lang === 'ar' ? 'Arabic' : 'English'}</title>\n<style>${fonts}${css.replace(':root {\n  color-scheme: light dark;', `:root {\n  color-scheme: ${f.theme ?? 'light'};`)}body{margin:0}</style>\n</head>\n<body>${inner}</body>\n</html>\n`;
  writeFileSync(`${plain}${f.file}.html`, file);
  const p = await browser.newPage({ viewport: { width: f.w, height: 800 } }); await p.setContent(file); await p.evaluate(() => document.fonts.ready.then(() => undefined));
  const h = await p.evaluate(() => Math.ceil(document.documentElement.scrollHeight)), wide = await p.evaluate(() => { // the page clips what sticks out, so look past that
    document.querySelector<HTMLElement>('.app')!.style.overflowX = 'visible'; return document.documentElement.scrollWidth;
  }); await p.close();
  if (wide > f.w) throw new Error(`${f.file} is ${wide} wide, not ${f.w}`);
  writeFileSync(`${canvas}${name}.dc.html`, `<!doctype html>\n<html lang="${f.lang}">\n<head>\n<meta charset="utf-8">\n<title>${f.screen}, ${f.lang === 'ar' ? 'Arabic' : 'English'}</title>\n<script src="./support.js"></script>\n</head>\n<body>\n<x-dc>\n<helmet>\n<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Readex+Pro:wght@160..700&display=swap">\n<style>${css}\n${scheme(f)}</style>\n</helmet>\n${inner}\n</x-dc>\n<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":${f.w},"height":${h}}}'>\nclass Component extends DCLogic {\n  renderVals() { return {}; }\n}\n</script>\n</body>\n</html>\n`);
  done.push({ f, h });
}
for (const f of FRAMES) {
  const ctx = await browser.newContext({ viewport: { width: f.w, height: 900 }, locale: f.lang === 'ar' ? 'ar-EG' : 'en-GB', reducedMotion: 'reduce' }), p = await ctx.newPage(); p.setDefaultTimeout(8000);
  await p.addInitScript(() => { crypto.getRandomValues = ((a: Uint16Array) => { a[0] = 4826; return a; }) as typeof crypto.getRandomValues; }); // the same handover code every time
  await ctx.route('**/*', (r) => r.fulfill({ contentType: 'text/html', body: html }));
  await p.goto('http://demo.test/'); await p.waitForSelector('#main h1'); await f.go(p);
  if (await p.getAttribute('html', 'lang') !== f.lang) await act(p, 'lang', f.lang);
  await save(f, await capture(p), (await p.evaluate(() => document.body.dataset['view']))!); await ctx.close();
}
for (const d of iphone()) await save({ file: d.file, screen: d.screen, group: 'iphone', lang: d.lang, w: PHONE, ...(d.theme ? { theme: d.theme } : {}) }, d.body, 'iphone');
await save({ file: 'foundations', screen: 'Foundations: colour, type, spacing, icons and states', group: 'foundations', lang: 'en', w: DESK }, foundations(css), 'foundations');
await browser.close();

// Lay the frames out: one canvas page a group, a row for each screen size.
const PAGES: [Group, string][] = [['website', 'Website'], ['dashboard', 'Dashboard'], ['walkthrough', 'Walkthrough'], ['rules', 'Rules and results'], ['iphone', 'iPhone app'], ['foundations', 'Foundations']];
const boards: Record<string, object> = {}, order: string[] = [], notes: Record<string, object> = {};
for (const [g, name] of PAGES) {
  let y = 0;
  for (const w of [DESK, PHONE]) {
    const row = done.filter((d) => d.f.group === g && d.f.w === w); if (row.length === 0) continue;
    let x = 0;
    for (const { f, h } of row) { const path = `${f.file === 'website-desktop-en' ? 'Main' : f.file}.dc.html`; boards[path] = { x, y, w: f.w, h, title: `${f.screen}, ${f.lang === 'ar' ? 'Arabic' : 'English'}`, page: g, expand: 'fill' }; order.push(path); x += f.w + 80; }
    notes[`${g}-${w}`] = { x: 0, y: y - 240, text: `${name}, ${w === DESK ? 'desktop' : 'phone'}`, kind: 'title1', maxW: Math.max(1200, x - 80), page: g };
    y += Math.max(...row.map((r) => r.h)) + 480;
  }
}
writeFileSync(`${canvas}canvas.json`, JSON.stringify({ v: 3, createdOnFiles: { v: 1, at: new Date().toISOString().replace(/\.\d+Z/, 'Z') }, title: NAME.en, launch: { view: 'canvas', page: 'website' }, pages: PAGES.map(([id, name]) => ({ id, name })), boards, order, notes, designSystems: [] }));
writeFileSync(`${plain}index.md`, `# Design frames\n\nDrawn from the built page by \`npm run design:frames\`. Each file stands alone: styles and fonts are inside, and no script is needed. Every frame of the website, dashboard and walkthrough shows something that is built. The iPhone frames are drawn from the app\'s own words and real answers of the API, because nobody has run the app yet.\n\n| File | Screen | Language | Width | Height |\n|---|---|---|---|---|\n${done.map(({ f, h }) => `| ${f.file}.html | ${f.screen} | ${f.lang === 'ar' ? 'Arabic' : 'English'} | ${f.w} | ${h} |`).join('\n')}\n`);
console.log(`Wrote ${done.length} frames to design/dist`);
/** The same list for a script. `lang` is the page's own language code. */
writeFileSync(`${plain}index.json`, `${JSON.stringify(done.map(({ f, h }) => ({ file: `${f.file}.html`, title: f.screen, screen: f.group, device: f.w === PHONE ? 'phone' : 'desktop', theme: f.theme ?? 'light', lang: f.lang, width: f.w, height: h })), null, 2)}\n`);
