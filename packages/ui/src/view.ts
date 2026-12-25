import { KIND_OF, CATALOG, COUNTRY_PROFILES, formatDate, formatNumber, localParts, addDays, type Lang, type Extraction, type LineFacts, type Offer, type Question, type RuleReport, type Unit } from '@frd/domain';
import bike from 'lucide-static/icons/bike.svg';
import check from 'lucide-static/icons/check.svg';
import chevron from 'lucide-static/icons/chevron-down.svg';
import circleCheck from 'lucide-static/icons/circle-check.svg';
import circlePause from 'lucide-static/icons/circle-pause.svg';
import circleX from 'lucide-static/icons/circle-x.svg';
import clipboard from 'lucide-static/icons/clipboard-check.svg';
import clock from 'lucide-static/icons/clock.svg';
import hand from 'lucide-static/icons/heart-handshake.svg';
import headset from 'lucide-static/icons/headset.svg';
import message from 'lucide-static/icons/message-square.svg';
import phone from 'lucide-static/icons/phone.svg';
import play from 'lucide-static/icons/play.svg';
import restart from 'lucide-static/icons/rotate-ccw.svg';
import scan from 'lucide-static/icons/scan-text.svg';
import shield from 'lucide-static/icons/shield-check.svg';
import store from 'lucide-static/icons/store.svg';
import warn from 'lucide-static/icons/triangle-alert.svg';
import { STRINGS, type Strings } from './strings.ts';

const ICONS = { bike, check, chevron, circleCheck, circlePause, circleX, clipboard, clock, hand, headset, message, phone, play, restart, scan, shield, store, warn };
export type IconName = keyof typeof ICONS;
/** Decorative: the words beside an icon always carry the meaning. */
export const icon = (n: IconName, cls = ''): string => ICONS[n].replace(/<!--.*?-->/s, '').replace(/class="[^"]*"/, `class="icon ${cls}" aria-hidden="true"`).replace(/\s(?:width|height)="24"/g, '').trim();
export const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const DECISION_ICON = { ALLOW: 'circleCheck', HOLD: 'circlePause', BLOCK: 'circleX' } as const;

export type PlaceKey = 'EG' | 'GB' | 'DE' | 'US';
/** What the shared parts need to know about an offer. The demo fills it from memory, and the app from the API. */
export interface RunView {
  readonly place: { key: PlaceKey; timeZone: string; donor: Record<Lang, string>; receiver: Record<Lang, string> };
  readonly no: number | string; now: string; form: LineFacts[]; questions: Question[]; extraction: Extraction | null; offer: Offer | null; editing: boolean;
}
export interface Page { lang: Lang; run: RunView }

const FEW_AR: Record<Unit, string> = { piece: 'قطع', box: 'علب', bag: 'أكياس', tray: 'صواني', kg: 'كجم' };

/** Everything that depends on the language or the city, in one place. */
export class Fmt {
  readonly s: Strings; readonly lang: Lang; readonly n: (x: number) => string; readonly c: (typeof CATALOG)[Lang]; readonly place: PlaceKey; readonly zone: string; readonly locale: string;
  constructor(ui: { lang: Lang; run: { place: { key: PlaceKey; timeZone: string } } }) {
    this.lang = ui.lang; this.s = STRINGS[ui.lang]; this.n = formatNumber(ui.lang); this.c = CATALOG[ui.lang]; this.place = ui.run.place.key; this.zone = ui.run.place.timeZone;
    this.locale = ui.lang === 'ar' ? 'ar-EG' : COUNTRY_PROFILES[this.place]!.defaultLocale === 'en-US' ? 'en-US' : 'en-GB';
  }
  time(iso: string): string { return new Intl.DateTimeFormat(this.locale, { hour: 'numeric', minute: '2-digit', timeZone: this.zone }).format(new Date(iso)); }
  /** English words that open a phrase drop their capital inside a sentence. */
  low(t: string): string { return this.lang === 'en' ? t.charAt(0).toLowerCase() + t.slice(1) : t; }
  dayTime(iso: string, now: string): string {
    const d = localParts(iso, this.zone).date, today = localParts(now, this.zone).date;
    return `${d === today ? this.s.today : d === addDays(today, -1) ? this.s.yesterday : formatDate(d, this.lang)}${this.sep}${this.time(iso)}`;
  }
  /** Adds the day when it is not today, so a late clock is never mistaken for an early one. */
  at(iso: string, now: string): string { return localParts(iso, this.zone).date === localParts(now, this.zone).date ? this.time(iso) : this.dayTime(iso, now); }
  /** What left the donor, or what the charity took, or what was offered: the latest number a person gave. */
  moved(o: Offer, l: LineFacts): Pick<LineFacts, 'quantity' | 'unit'> { return { unit: l.unit, quantity: o.handover?.counts?.[l.lineId] ?? o.charity?.quantities[l.lineId] ?? l.quantity }; }
  list(xs: string[]): string { return new Intl.ListFormat(this.locale, { type: 'conjunction' }).format(xs); }
  /** The separator between short facts. */
  get sep(): string { return this.lang === 'ar' ? '، ' : ', '; }
  digits(s: string): string { return this.lang === 'ar' ? s.replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]!) : s; }
  /** The filling is part of the name when there is one, so two lines of the same pastry can be told apart. */
  item(l: LineFacts): string { return !l.itemCode ? this.s.notKnown : this.c.item[l.itemCode] + (l.fillings?.length && (KIND_OF[l.itemCode] === 'dry_bakery' || l.itemCode === 'filled_pastry') ? ` (${this.low(this.fillings(l))})` : ''); }
  /** "1 tray" and "2 trays". Arabic uses its plural from three to ten. */
  unit(u: Unit, n: number | null): string { return n === 1 && this.lang === 'en' ? u : this.lang === 'ar' && n !== null && n >= 3 && n <= 10 ? FEW_AR[u] : this.c.unit[u]; }
  amount(l: Pick<LineFacts, 'quantity' | 'unit'>): string { return l.quantity === null ? this.s.noCount : `${this.n(l.quantity)}${l.unit === null ? '' : ` ${this.unit(l.unit, l.quantity)}`}`; }
  fillings(l: LineFacts): string { return l.fillings === null ? this.s.notKnown : l.fillings.length === 0 ? this.s.plain : this.list(l.fillings.map((f) => this.c.filling[f])); }
  allergens(l: LineFacts): string { return l.allergens === null ? this.s.notKnown : l.allergens.length === 0 ? this.s.no : this.list(l.allergens.map((a) => this.c.allergen[a])); }
  kept(l: LineFacts): string { return !l.keptAs ? this.s.notKnown : this.c.keptAs[l.keptAs] + (typeof l.tempC === 'number' ? `${this.sep}${this.digits(String(l.tempC))}${this.s.celsius}` : ''); }
  printed(l: LineFacts): string { return !l.printedDate ? this.s.noLabel : l.printedDate.kind === 'unreadable' ? this.s.unreadable : `${this.s.rules.dates[l.printedDate.kind]} ${formatDate(l.printedDate.date!, this.lang)}`; }
}

export const stamp = (d: RuleReport['decision'], f: Fmt): string => `<div class="stamp ${d.toLowerCase()}">${icon(DECISION_ICON[d])}<span>${f.s.decision[d]}</span></div>`;
export const verdict = (d: RuleReport['decision'], f: Fmt): string => `<span class="verdict ${d.toLowerCase()}">${icon(DECISION_ICON[d])}${f.s.decision[d]}</span>`;
export const button = (act: string, text: string, kind: 'main' | 'quiet' = 'quiet', ic?: IconName, arg = ''): string => `<button type="button" class="${kind}" data-act="${act}"${arg ? ` data-arg="${esc(arg)}"` : ''}>${ic ? icon(ic) : ''}${esc(text)}</button>`;
export const yesNo = (name: string, q: string, value: boolean | null, f: Fmt): string => `<fieldset class="yn"><legend>${esc(q)}</legend><div>${([[true, f.s.yes], [false, f.s.no]] as const).map(([v, t]) => `<label><input type="radio" id="${name}-${v}" name="${name}" value="${v}" ${value === v ? 'checked' : ''}><span>${t}</span></label>`).join('')}</div></fieldset>`;
/** A number box that shows the digits of the page's language. */
export const numberBox = (id: string, value: number | null, f: Fmt, more = ''): string => `<input id="${id}" class="num" type="text" inputmode="numeric" maxlength="4" autocomplete="off" value="${value === null ? '' : f.digits(String(value))}" ${more}>`;
/** How many, with a button on each side. The box itself can still be typed in. */
export const stepper = (id: string, value: number | null, max: number, f: Fmt, more = ''): string => { const b = (by: number, sign: string, t: string) => `<button type="button" class="step" data-step="${by}" data-for="${id}" aria-label="${esc(t)}">${sign}</button>`; return `<span class="stepper">${b(-1, '\u2212', f.s.less)}${numberBox(id, value, f, `data-max="${max}" ${more}`)}${b(1, '+', f.s.more)}</span>`; };
/** The charity's one answer. It takes all of it until a number is made smaller. */
export const takeButton = (all: boolean, f: Fmt): string => `<button type="button" class="main" data-act="${all ? 'accept' : 'accept-part'}" data-all="${esc(f.s.accept)}" data-part="${esc(f.s.acceptPart)}">${esc(all ? f.s.accept : f.s.acceptPart)}</button>`;
/** Makes the step buttons work, and keeps the charity's button true to the numbers above it. */
export function listenToSteps(digits: () => (s: string) => string): void {
  document.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-step]'), box = b && (document.getElementById(b.dataset['for']!) as HTMLInputElement | null);
    if (!b || !box) return;
    const now = /^\d+$/.test(western(box.value)) ? Number(western(box.value)) : 0;
    box.value = digits()(String(Math.max(1, Math.min(Number(box.dataset['max']), now + Number(b.dataset['step']))))); box.dispatchEvent(new Event('input', { bubbles: true }));
  });
  document.addEventListener('input', (e) => {
    if (!(e.target as Element).id.startsWith('take-')) return;
    const all = [...document.querySelectorAll<HTMLInputElement>('[id^="take-"]')].every((x) => western(x.value) === x.dataset['max']), main = document.querySelector<HTMLElement>('[data-act="accept"], [data-act="accept-part"]');
    if (main) { main.dataset['act'] = all ? 'accept' : 'accept-part'; main.textContent = main.dataset[all ? 'all' : 'part']!; }
  });
}
/** A code, one digit to a square. It still reads as one number. */
export const pin = (code: string, f: Fmt): string => [...f.digits(code)].map((d) => `<i>${esc(d)}</i>`).join('');
/** A crate of mixed food, drawn: a loaf, a carton, an apple and a carrot. */
export const crate = (): string => '<svg class="crate" viewBox="0 0 132 100" aria-hidden="true"><path class="leaf" d="M106 26c-1-9 3-14 9-17M108 27c4-6 10-7 15-5M103 27c-4-6-8-8-13-7"/><path class="root" d="m98 30 14-4 6 34H92Z"/><path class="carton" d="M52 20h22l5 12v30H47V32Z"/><path class="fold" d="M47 32h32M58 20v-6h10v6"/><path class="crust" d="M12 52c0-14 9-22 19-22s19 8 19 22v12H12Z"/><path class="cut" d="M24 38l4 9M34 37l4 9"/><path class="apple" d="M87 40c-9-5-17 1-17 12 0 8 5 14 10 14h14c5 0 10-6 10-14 0-11-8-17-17-12Z"/><path class="stem" d="M87 40c0-5 1-8 4-10"/><path class="box" d="M6 58h120l-6 36H12Z"/><path class="slat" d="M9 74h114M44 58v36M88 58v36"/></svg>';
/** Reads Arabic or Western digits. Anything else is not a number. */
export const western = (t: string): string => t.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).trim();
export const options = (xs: readonly (readonly [string, string])[], selected: string): string => xs.map(([v, t]) => `<option value="${esc(v)}" ${v === selected ? 'selected' : ''}>${esc(t)}</option>`).join('');
