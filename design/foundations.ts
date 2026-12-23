import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

/** The reference frame. Colours and sizes are read out of the stylesheet, and contrast is worked out from them. */
const need = createRequire(import.meta.url);
const icon = (n: string) => readFileSync(need.resolve(`lucide-static/icons/${n}.svg`), 'utf8').replace(/<!--.*?-->/s, '').replace(/class="[^"]*"/, 'class="icon" aria-hidden="true"').replace(/\s(?:width|height)="24"/g, '').trim();
const ICONS = ['store', 'headset', 'heart-handshake', 'bike', 'message-square', 'scan-text', 'clipboard-check', 'shield-check', 'check', 'circle-check', 'circle-pause', 'circle-x', 'triangle-alert', 'clock', 'phone', 'play', 'rotate-ccw', 'chevron-down'];
const USE: Record<string, string> = { bg: 'Page', paper: 'Docket and fields', sink: 'Quiet band, photo ground', ink: 'Text', soft: 'Second text', line: 'Hairlines', edge: 'Control borders', accent: 'Actions, ink on the docket', 'on-accent': 'Text on accent', allow: 'Allow', hold: 'Hold', block: 'Block' };

const lum = (hex: string) => { const [r, g, b] = [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }) as [number, number, number]; return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a: string, b: string): number => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number]; return (x + 0.05) / (y + 0.05); };

export const FOUNDATIONS_CSS = '.fnd{padding:48px 40px 72px;display:grid;gap:56px}.fnd h2{margin-block-end:16px}.fnd .sw{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:28px 24px}.sw i{display:block;height:72px;border:1px solid var(--line);border-radius:4px;margin-block-end:8px}.sw span{display:block;font-size:13px}.fnd .ty>div{display:grid;grid-template-columns:180px 1fr 1fr;gap:24px;align-items:baseline;padding-block:12px;border-block-end:1px solid var(--line)}.fnd .ty dt span{display:block}.fnd .ty dd{line-height:1.5}.sp{display:flex;gap:28px;align-items:end}.sp i{display:block;background:var(--accent);height:14px;margin-block-end:6px}.ic{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:20px}.ic li{display:flex;gap:10px;align-items:center;font-size:15px}.ic .icon{width:24px;height:24px}.st{display:grid;grid-template-columns:200px 1fr;gap:20px 32px;align-items:center}.st>div{display:flex;flex-wrap:wrap;gap:16px;align-items:center}.focus{outline:2px solid var(--accent);outline-offset:2px}.st input.num{width:120px}.fnd .page-w{max-width:70ch}';
export function tokens(css: string): Record<string, [light: string, dark: string]> {
  return Object.fromEntries([...css.matchAll(/--([a-z-]+): light-dark\((#[0-9a-f]{6}), (#[0-9a-f]{6})\)/g)].map((m) => [m[1]!, [m[2]!, m[3]!]]));
}
export function foundations(css: string): string {
  const t = tokens(css), text = ['ink', 'soft', 'accent', 'allow', 'hold', 'block'];
  const swatch = (k: string) => `<li><i style="background:var(--${k})"></i><strong>${k}</strong><span class="note">${USE[k] ?? ''}</span><span class="note">${t[k]![0]} light<br>${t[k]![1]} dark${text.includes(k) ? `<br>${contrast(t[k]![0], t['bg']![0]).toFixed(1)} to 1 on the page, ${contrast(t[k]![1], t['bg']![1]).toFixed(1)} in dark` : ''}</span></li>`;
  const size = (name: string, px: string, en: string, ar: string) => `<div><dt>${name}<span class="note">${px}</span></dt><dd style="font-size:${px}">${en}</dd><dd lang="ar" dir="rtl" style="font-size:${px}">${ar}</dd></div>`;
  const stamp = (k: string, ic: string, w: string) => `<div class="stamp ${k}">${icon(ic)}<span>${w}</span></div>`;
  return `<main class="fnd"><header><h1>Foundations</h1><p class="lead page-w">One idea runs through every screen. Pencil is what the reader proposed, ink is what a person confirmed, and the stamp is the decision of fixed rules. Everything else stays quiet.</p></header>
  <section><h2>Colour</h2><ul class="sw">${Object.keys(t).map(swatch).join('')}</ul></section>
  <section><h2>Type</h2><p class="note page-w">Readex Pro for both scripts. Arabic keeps letter spacing at zero and gets taller lines, 1.75 for text and 1.5 for headings. Arabic screens use Arabic digits, except in rule numbers, versions and codes from the source.</p><dl class="ty">${size('Page title', '40px', 'Dispatcher’s desk', 'مكتب المنسّق')}${size('Heading', '22px', 'The rules hold this offer', 'القواعد تعلّق هذا العرض')}${size('Read-back', '18px', 'Loaves, 30 pieces, baked today', 'عيش فينو، ٤٠ قطعة، الخَبز اليوم')}${size('Text', '16px', 'Nothing moves until a person approves it.', 'لا يتحرك الطعام قبل موافقة شخص.')}${size('Labels', '15px', 'Time now, drop-off, charity closes', 'الوقت الآن، الوصول، إغلاق الجمعية')}${size('Small print', '13px', 'Read from “about 30”', 'من عبارة «حوالي أربعين»')}</dl></section>
  <section><h2>Spacing and shape</h2><div class="sp">${[4, 8, 12, 16, 24, 32, 48, 72].map((n) => `<div><i style="width:${n}px"></i><span class="note">${n}</span></div>`).join('')}</div><p class="note page-w" style="margin-block-start:12px">Controls have a 6 px corner and are at least 44 px tall. Groups are divided by hairlines and space. The docket is the only sheet of paper on a screen.</p></section>
  <section><h2>Icons</h2><p class="note">Lucide, stroke 1.75. An icon always sits beside words.</p><ul class="ic" style="margin-block-start:16px">${ICONS.map((n) => `<li>${icon(n)}${n}</li>`).join('')}</ul></section>
  <section><h2>States</h2><div class="st">
    <h3>Main button</h3><div><button type="button" class="main">${icon('check')}Confirm these facts</button><button type="button" class="main" style="background:color-mix(in oklab, var(--accent), var(--ink) 18%)">${icon('check')}Hover</button><button type="button" class="main focus">${icon('check')}Keyboard focus</button><button type="button" class="main" disabled="disabled">Reading</button></div>
    <h3>Quiet button</h3><div><button type="button">Correct the facts</button><button type="button" style="background:var(--sink)">Hover</button><button type="button" class="focus">Keyboard focus</button></div>
    <h3>Field</h3><div><input class="num" type="text" value="30" aria-label="Quantity"><input class="num focus" type="text" value="30" aria-label="Quantity with focus"><span class="bad">That code is wrong. Tries left: 4.</span></div>
    <h3>Message choice</h3><div class="samples"><label><input type="radio" name="s" checked="checked"><span>An ordinary offer</span></label><label><input type="radio" name="s"><span>Hidden instructions</span></label></div>
    <h3>Yes or no</h3><fieldset class="yn" style="width:420px"><legend>Is it wrapped?</legend><div><label><input type="radio" name="y" checked="checked"><span>Yes</span></label><label><input type="radio" name="y"><span>No</span></label></div></fieldset>
    <h3>Stamp</h3><div>${stamp('allow', 'circle-check', 'Allow')}${stamp('hold', 'circle-pause', 'Hold')}${stamp('block', 'circle-x', 'Block')}</div>
    <h3>Pencil and ink</h3><div><span class="pencil">Loaves, 30 pieces</span><span class="ink">Loaves, 30 pieces</span><span class="blank">Not known</span></div>
  </div></section></main>`;
}
