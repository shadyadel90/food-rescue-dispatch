import type { ExtractionInput } from './types.ts';

/*
 * Hides contact details before any reader, the cache or the evidence check sees the text. Nothing is ever put back.
 * When a number could be a phone number or a count, it is hidden: a person can still type a count, and what was sent cannot be taken back.
 */
export type Mark = '[phone]' | '[email]' | '[link]' | '[number]';
interface Span { start: number; end: number; mark: Mark | null }

/** One character for one, so that a place in this copy is the same place in the text. */
const latin = (s: string) => s.replace(/[٠-٩۰-۹０-９]/g, (d) => String(d.charCodeAt(0) - (d >= '０' ? 0xff10 : d >= '۰' ? 0x6f0 : 0x660))).replace(/＋/g, '+').replace(/＠/g, '@');

/** Spaces of one line, and the unseen marks for writing direction that phones put around numbers. */
const BLANK = String.raw`\p{Zs}\t\u00ad\u061c\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff`, S = `[${BLANK}]`;
const SEP = String.raw`[${BLANK}().\-\u2010-\u2015\u2212/_·•*]`;
const re = (s: string) => new RegExp(s, 'giu');

const TLD = '(?:com|net|org|info|biz|io|co|app|dev|shop|store|site|online|link|uk|de|eg|eu|xyz)';
const PATTERNS: readonly [RegExp, Mark][] = [
  [re(String.raw`[\p{L}\p{N}._%+\-]+@(?:[\p{L}\p{N}\-]+\.)+\p{L}{2,}`), '[email]'],
  [re(String.raw`[\p{L}\p{N}._%+\-]+${S}+@${S}*(?:[\p{L}\p{N}\-]+\.)+${TLD}(?![\p{L}\p{N}])|[\p{L}\p{N}._%+\-]+@${S}+(?:[\p{L}\p{N}\-]+\.)+${TLD}(?![\p{L}\p{N}])`), '[email]'],
  [re(String.raw`(?:[a-z][a-z0-9+.\-]*://|www\.)[^\s<>"'،؛]+`), '[link]'],
  [re(String.raw`(?<![\p{L}\p{N}@])(?:[a-z0-9\-]+\.)+(?:${TLD}(?![a-z0-9])(?:[/?#:][^\s<>"'،؛]*)?|[a-z]{2,}/[^\s<>"'،؛]+)`), '[link]'],
];

const DAY = '(?:0?[1-9]|[12]\\d|3[01])', MONTH = '(?:0?[1-9]|1[0-2])', YEAR = '(?:19|20)\\d\\d', HOUR = '(?:[01]?\\d|2[0-3])';
const alone = (s: string) => `(?<![\\d+]|\\d[.:/\\-])${s}(?!\\d)`;
/** Not the later part of a longer number. */
const FIRST = `(?<!\\d${SEP}{1,3})`;
/** Dates and times look a little like phone numbers, so they are set aside first. */
const KEPT: readonly RegExp[] = [
  re(alone(`${YEAR}${S}*([-./])${S}*${MONTH}${S}*\\1${S}*${DAY}(?:T[\\d:.]+Z?)?`)),
  re(alone(`(?:${DAY}${S}*/${S}*${MONTH}|${MONTH}${S}*/${S}*${DAY})${S}*/${S}*(?:${YEAR}|\\d\\d)`)),
  re(`${alone(`(?:${DAY}([-. ])${MONTH}|${MONTH}([-. ])${DAY})(?:\\1|\\2)${YEAR}`)}(?!${SEP}?\\d{4})`), // four more digits make it a phone number
  re(`${FIRST}${alone(`(?:${DAY}/${MONTH}|${MONTH}/${DAY})`)}(?!${SEP}{1,3}\\d{3})`),
  re(alone(`${HOUR}${S}?:${S}?[0-5]\\d(?::[0-5]\\d)?`)),
  re(`${FIRST}${alone(`${HOUR}\\.[0-5]\\d(?:${S}*[-\\u2013]${S}*${HOUR}\\.[0-5]\\d)?`)}(?!\\.\\d|${SEP}{0,3}(?:\\d{4}|(\\d{2,3})${SEP}\\d\\d))`),
  re(`${FIRST}${alone(`(?:[01]\\d|2[0-3])[0-5]\\d${S}*[-\\u2013]${S}*(?:[01]\\d|2[0-3])[0-5]\\d`)}(?!${SEP}{1,3}\\d)`),
];
const RUN = re(`(?:\\+${SEP}{0,2})?\\d(?:${SEP}{0,5}\\d)*`), GROUP = /\d+/g;

interface Group { text: string; start: number; end: number }
/** The phone numbers and long numbers in one run of digits. A count that stands beside a phone number stays. */
function inRun(run: string, at: number, out: Span[]): void {
  const g: Group[] = [...run.matchAll(GROUP)].map((m) => ({ text: m[0], start: at + m.index, end: at + m.index + m[0].length }));
  const plus = (i: number) => i === 0 && run.startsWith('+');
  const hide = (from: number, to: number, mark: Mark) => out.push({ start: plus(from) ? at : g[from]!.start, end: g[to]!.end, mark });
  let rest = 0; // the first group that nothing has claimed
  const left = (to: number) => { if (to > rest) leftover(g.slice(rest, to), out); };
  for (let i = 0; i < g.length; i++) {
    const t = g[i]!.text, next = (n: number) => g[i + n]?.text ?? '';
    let last = -1;
    const abroad = plus(i) || /^00[1-9]/.test(t) || (t === '00' && i + 1 < g.length);
    if (abroad || t.startsWith('0')) {
      // An international number has up to 13 digits, one at home has up to 12. The "(0)" inside one is not dialled.
      const enough = !abroad ? 11 : /^(?:00)?1/.test(t) ? 11 : 12;
      let n = abroad && t.startsWith('00') ? t.length - 2 : t.length, j = i, long = t.length >= 7;
      while (j + 1 < g.length && n < enough) {
        const more = g[j + 1]!.text;
        if ((long && n >= 9) || n + more.length > 13) break;
        n += more === '0' ? 0 : more.length; long ||= more.length >= 7; j++;
      }
      if (n >= (abroad ? 8 : 9)) last = j;
    } else if (/^\d{3}$/.test(t) && /^\d{3}$/.test(next(1)) && /^\d{4}$/.test(next(2))) last = i + 2;
    else if (t.length >= 7) last = i;
    if (last < 0) continue;
    const from = last === i + 2 && !abroad && i > rest && g[i - 1]!.text === '1' ? i - 1 : i; // the 1 in front of a US number
    left(from); hide(from, last, abroad || last > i || (t.length >= 9 && t.length <= 13) ? '[phone]' : '[number]');
    i = last; rest = last + 1;
  }
  left(g.length);
}
/** Groups with no prefix that says what they are. Round numbers and short ones are counts, such as "10 20 30 40 50" or "1200-1500". */
function leftover(g: Group[], out: Span[]): void {
  const n = g.reduce((a, x) => a + x.text.length, 0), round = g.every((x) => /^[1-9]\d*0$/.test(x.text));
  if (round || n < 7 || (n < 10 && !(g.length === 2 && g.every((x) => x.text.length >= 3)))) return;
  out.push({ start: g[0]!.start, end: g.at(-1)!.end, mark: '[phone]' });
}

/** The text with a mark in place of every phone number, e-mail address, link and long number. */
export function mask(text: string): string {
  let t = latin(text);
  const spans: Span[] = [];
  // What was found is blanked out in the copy, so nothing is found twice and no place moves.
  const take = (p: RegExp, mark: Mark | null) => { t = t.replace(p, (m, ...a) => {
    const start = a.find((x) => typeof x === 'number') as number, shown = mark === '[link]' ? m.replace(/[.,;:!?)\]]+$/, '') : m;
    if (mark) spans.push({ start, end: start + shown.length, mark });
    return '\n'.repeat(shown.length) + m.slice(shown.length);
  }); };
  for (const [p, mark] of PATTERNS) take(p, mark);
  for (const p of KEPT) take(p, null);
  for (const m of t.matchAll(RUN)) inRun(m[0], m.index, spans);
  let out = '', at = 0;
  for (const s of spans.sort((a, b) => a.start - b.start)) { out += text.slice(at, s.start) + s.mark; at = s.end; }
  return out + text.slice(at);
}
/** The only form of an offer that a reader may see. */
export const maskInput = (i: ExtractionInput): ExtractionInput => ({ ...i, message: mask(i.message), photos: i.photos.map((p) => ({ ...p, photoId: mask(p.photoId), text: p.text === null ? null : mask(p.text) })) });
/** The text without the marks, for a check that looks at letters. */
export const withoutMarks = (s: string): string => s.replace(/\[(?:phone|email|link|number)\]/g, ' ');
