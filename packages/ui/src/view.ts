import { CATALOG, COUNTRY_PROFILES, foodType, fromCelsius, packForCountry, formatDate, formatNumber, localParts, addDays, type Lang, type Extraction, type LineFacts, type Offer, type Question, type RuleReport, type Unit } from '@frd/domain';
import ban from 'lucide-static/icons/x.svg';
import pause from 'lucide-static/icons/pause.svg';
import bike from 'lucide-static/icons/bike.svg';
import check from 'lucide-static/icons/check.svg';
import chevron from 'lucide-static/icons/chevron-down.svg';
import circleX from 'lucide-static/icons/circle-x.svg';
import clock from 'lucide-static/icons/clock.svg';
import hand from 'lucide-static/icons/heart-handshake.svg';
import headset from 'lucide-static/icons/headset.svg';
import message from 'lucide-static/icons/message-square.svg';
import phone from 'lucide-static/icons/phone.svg';
import play from 'lucide-static/icons/play.svg';
import store from 'lucide-static/icons/store.svg';
import warn from 'lucide-static/icons/triangle-alert.svg';
import { STRINGS, type Strings } from './strings.ts';

const ICONS = { ban, pause, bike, check, chevron, circleX, clock, hand, headset, message, phone, play, store, warn };
export type IconName = keyof typeof ICONS;
/** Decorative: the words beside an icon always carry the meaning. */
export const icon = (n: IconName, cls = ''): string => ICONS[n].replace(/<!--.*?-->/s, '').replace(/class="[^"]*"/, `class="icon ${cls}" aria-hidden="true"`).replace(/\s(?:width|height)="24"/g, '').trim();
export const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export type PlaceKey = 'EG' | 'GB' | 'DE' | 'US';
/** What the shared parts need to know about an offer. The demo fills it from memory, and the app from the API. */
export interface RunView {
  readonly place: { key: PlaceKey; timeZone: string; donor: Record<Lang, string>; receiver: Record<Lang, string> };
  readonly no: number | string; now: string; form: LineFacts[]; questions: Question[]; extraction: Extraction | null; offer: Offer | null; editing: boolean;
  /** What the person said they do not know, so it is not asked again. */ skipped: string[];
}
export interface Page { lang: Lang; run: RunView }

const FEW_AR: Record<Unit, string> = { piece: 'قطع', box: 'علب', bag: 'أكياس', tray: 'صواني', kg: 'كجم', portion: 'وجبات', crate: 'أقفاص' };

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
  /** What left the bakery, or what the charity took, or what was offered: the latest number a person gave. */
  moved(o: Offer, l: LineFacts): Pick<LineFacts, 'quantity' | 'unit'> { return { unit: l.unit, quantity: o.handover?.counts?.[l.lineId] ?? o.charity?.quantities[l.lineId] ?? l.quantity }; }
  list(xs: string[]): string { return new Intl.ListFormat(this.locale, { type: 'conjunction' }).format(xs); }
  /** The separator between short facts. */
  get sep(): string { return this.lang === 'ar' ? '، ' : ', '; }
  digits(s: string): string { return this.lang === 'ar' ? s.replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]!) : s; }
  /** The filling is part of the name when there is one, so two lines of the same pastry can be told apart. */
  item(l: LineFacts): string { return !l.itemCode ? this.s.notKnown : this.c.item[l.itemCode] + (l.fillings?.length && l.itemCode !== 'cream_cake' ? ` (${this.low(this.fillings(l))})` : ''); }
  /** "1 tray" and "2 trays". Arabic uses its plural from three to ten. */
  unit(u: Unit, n: number | null): string { return n === 1 && this.lang === 'en' ? u : this.lang === 'ar' && n !== null && n >= 3 && n <= 10 ? FEW_AR[u] : this.c.unit[u]; }
  amount(l: Pick<LineFacts, 'quantity' | 'unit'>): string { return l.quantity === null ? this.s.noCount : `${this.n(l.quantity)}${l.unit === null ? '' : ` ${this.unit(l.unit, l.quantity)}`}`; }
  fillings(l: LineFacts): string { return l.fillings === null ? this.s.notKnown : l.fillings.length === 0 ? this.s.plain : this.list(l.fillings.map((f) => this.c.filling[f])); }
  allergens(l: LineFacts): string { return l.allergens === null ? this.s.notKnown : l.allergens.length === 0 ? this.s.quiz.noAllergens : this.list(l.allergens.map((a) => this.c.allergen[a])); }
  /** The place where the food was kept, with its temperature. */
  kept(l: LineFacts): string { return !l.storage ? this.s.notKnown : [this.s.quiz.storages[l.storage], ...(l.storage !== 'room' && typeof l.temperatureC === 'number' ? [this.degrees(l.temperatureC)] : [])].join(this.sep); }
  get scale(): 'C' | 'F' { return packForCountry(this.place).temperature.scale; }
  degrees(c: number): string { return this.lang === 'ar' ? `${this.n(fromCelsius(c, this.scale))} درجة` : `${this.n(fromCelsius(c, this.scale))}°${this.scale}`; }
  /** "Baked" for bread, "Cooked" for a meal, and nothing for food where no rule looks at an hour. */
  made(l: LineFacts): 'baked' | 'cooked' | null { const t = foodType(l.itemCode); return t === 'cooked' ? 'cooked' : t === 'bakery' || t === null ? 'baked' : null; }
  title(l: LineFacts): string { return `${this.item(l)}${this.sep}${this.amount(l)}`; }
  printed(l: LineFacts): string { return !l.printedDate ? this.s.noLabel : l.printedDate.kind === 'unreadable' ? this.s.unreadable : `${this.s.rules.dates[l.printedDate.kind]} ${formatDate(l.printedDate.date!, this.lang)}`; }
}

/** A coloured dot and a word. The word always carries the meaning. */
export const dot = (kind: string, text: string): string => `<span class="verdict ${kind.toLowerCase()}">${text}</span>`;
export const verdict = (d: RuleReport['decision'], f: Fmt): string => dot(d, f.s.decision[d]);
/** Only the other language is offered. The one in use is on the page already. */
export const langButton = (lang: Lang): string => `<div class="lang"><button type="button" data-act="lang" data-arg="${lang === 'ar' ? 'en' : 'ar'}" lang="${lang === 'ar' ? 'en' : 'ar'}">${lang === 'ar' ? 'English' : 'العربية'}</button></div>`;
export const RING_ICON = { ALLOW: 'check', HOLD: 'pause', BLOCK: 'ban' } as const;
export const button = (act: string, text: string, kind: 'main' | 'quiet' | 'plain' = 'quiet', ic?: IconName, arg = ''): string => `<button type="button" class="${kind}" data-act="${act}"${arg ? ` data-arg="${esc(arg)}"` : ''}>${ic ? icon(ic) : ''}${esc(text)}</button>`;
export const yesNo = (name: string, q: string, value: boolean | null, f: Fmt): string => `<fieldset class="yn"><legend>${esc(q)}</legend><div>${([[true, f.s.yes], [false, f.s.no]] as const).map(([v, t]) => `<label><input type="radio" id="${name}-${v}" name="${name}" value="${v}" ${value === v ? 'checked' : ''}><span>${t}</span></label>`).join('')}</div></fieldset>`;
/** A number box that shows the digits of the page's language. */
export const numberBox = (id: string, value: number | null, f: Fmt, more = ''): string => `<input id="${id}" class="num" type="text" inputmode="numeric" maxlength="4" autocomplete="off" value="${value === null ? '' : f.digits(String(value))}" ${more}>`;
/** Reads Arabic or Western digits. Anything else is not a number. */
export const western = (t: string): string => t.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).trim();
export const options = (xs: readonly (readonly [string, string])[], selected: string): string => xs.map(([v, t]) => `<option value="${esc(v)}" ${v === selected ? 'selected' : ''}>${esc(t)}</option>`).join('');
