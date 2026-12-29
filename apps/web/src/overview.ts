import type { Lang } from '@frd/domain';
import { button, esc, Fmt, icon, options, SITE } from '@frd/ui';
import { api, ApiError, type Count, type Me, type Operations } from './api.ts';
import { OVERVIEW } from './overview-words.ts';
import { WORDS } from './words.ts';

export type ViewTab = 'operations' | 'overview';
/** What a person may open besides the offers. The server and Postgres decide again. */
export const viewsOf = (me: Me): ViewTab[] => [...(me.role === 'dispatcher' || me.role === 'admin' ? ['operations' as const] : []), ...(me.overview ? ['overview' as const] : [])];
export const isView = (t: string): t is ViewTab => t === 'operations' || t === 'overview';
const DAYS = [7, 14, 30, 90];
const view: { operations: Operations | null; counts: Count[] | null; days: number; fault: string | null } = { operations: null, counts: null, days: 14, fault: null };
let ticket = 0; // an answer that comes after a newer question, or after signing out, is dropped

export function resetViews(): void { ticket++; Object.assign(view, { operations: null, counts: null, days: 14, fault: null }); }
/** What is on the page. The clock is left out, or it would be drawn again each time. */
const drawn = (): string => JSON.stringify({ ...view, operations: view.operations && { ...view.operations, now: '' } });
/** Asks the server again. True when something on the page changed. A session that ended is for the caller. */
export async function loadView(tab: ViewTab): Promise<boolean> {
  const mine = ++ticket, before = drawn();
  try {
    if (tab === 'operations') { const x = await api.operations(); if (mine !== ticket) return false; view.operations = x; }
    else { const x = await api.overview(view.days); if (mine !== ticket) return false; view.counts = x; }
    view.fault = null;
  } catch (e) { if (mine !== ticket) return false; if (!(e instanceof ApiError) || e.status === 401) throw e; view.fault = e.code; if (e.code === 'role_not_permitted') Object.assign(view, { operations: null, counts: null }); }
  return drawn() !== before;
}
export function choseDays(value: string): boolean { const n = Number(value); if (!DAYS.includes(n) || n === view.days) return false; Object.assign(view, { days: n, counts: null }); return true; }

const cells = (xs: string[]) => xs.map((x) => `<td>${x}</td>`).join('');
const table = (name: string, heads: string[], rows: string): string => `<div class="scroll" tabindex="0" role="region" aria-label="${esc(name)}"><table class="log-table"><thead><tr>${heads.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`;

export function viewPage(tab: ViewTab, nav: string, lang: Lang, me: Me): string {
  const all = OVERVIEW[lang], w = all[tab], f = new Fmt({ lang, run: { place: { key: me.country as 'GB', timeZone: me.place.timeZone } } }), there = tab === 'operations' ? view.operations : view.counts;
  const fault = view.fault ? `<p class="error">${icon('warn')}${view.fault === 'role_not_permitted' ? all.notAllowed : view.fault === 'offline' ? WORDS[lang].needsNet : all.failed}</p>${button('view-again', WORDS[lang].retry, 'quiet', 'restart')}` : '';
  return `<section class="app board">${nav}<h1 id="work-h" tabindex="-1">${w.title}</h1><p class="lead">${w.lead}</p>${fault}${there ? (tab === 'operations' ? now(view.operations!, f) : totals(view.counts!, f)) : fault ? '' : `<p>${WORDS[lang].loading}</p>`}</section>`;
}
function now(o: Operations, f: Fmt): string {
  const w = OVERVIEW[f.lang].operations, several = new Set([...o.open, ...o.received].map((r) => r.area)).size > 1, area = (a: string | null) => (several ? [`<bdi>${esc(a ?? '')}</bdi>`] : []), areaHead = several ? [w.area] : [];
  const holder = (r: Operations['open'][number]) => { const name = r.holder === 'source' ? r.source : r.holder === 'destination' ? r.destination : r.person; return name ? `${esc(name)}<span class="note">${w.at[r.holder]}</span>` : w.at[r.holder]; };
  return `<section><h2>${w.open} <span class="note">${f.n(o.open.length)}</span></h2>${o.open.length === 0 ? `<p class="none">${w.noneOpen}</p>` : table(w.open, [w.from, ...areaHead, w.holder, w.since, w.to, w.state, w.lateHead], o.open.map((r) => `<tr><th scope="row"><a href="#${r.id}">${esc(r.source)}</a></th>${cells([...area(r.area), holder(r), `<time>${f.at(r.since, o.now)}</time>`, r.destination ? esc(r.destination) : w.toNone, SITE[f.lang].desk.status[r.status], r.late ? `<span class="late">${icon('clock')}${w.late[r.late]}</span>` : w.onTime])}</tr>`).join(''))}${o.more ? `<p class="note">${w.more(f.n(o.open.length))}</p>` : ''}</section>
    <section><h2>${w.received} <span class="note">${f.n(o.received.length)}</span></h2>${o.received.length === 0 ? `<p class="none">${w.noneReceived}</p>` : table(w.received, [w.from, ...areaHead, w.to, w.signedBy, w.when, w.served], o.received.map((r) => `<tr><th scope="row"><a href="#${r.id}">${esc(r.source)}</a></th>${cells([...area(r.area), esc(r.destination), r.person ? esc(r.person) : '', `<time>${f.time(r.at)}</time>`, r.served === null ? w.notWritten : f.n(r.served)])}</tr>`).join(''))}</section>`;
}

const sum = (xs: Count[]) => xs.reduce((a, x) => ({ offers: a.offers + x.offers, delivered: a.delivered + x.delivered, refused: a.refused + x.refused, waiting: a.waiting + x.waiting, served: x.served === null ? a.served : (a.served ?? 0) + x.served }), { offers: 0, delivered: 0, refused: 0, waiting: 0, served: null as number | null });
/** The server sends one row for each source and destination. Each table here adds the same rows up in another way, so all of them come to the same total. */
function totals(counts: Count[], f: Fmt): string {
  const w = OVERVIEW[f.lang].overview, lands = new Intl.DisplayNames([f.locale], { type: 'region' }), land = (c: string) => lands.of(c) ?? c;
  const heads = [w.offers, w.delivered, w.refused, w.served, w.waiting], numbers = (xs: Count[]) => { const s = sum(xs); return cells([f.n(s.offers), f.n(s.delivered), f.n(s.refused), s.served === null ? OVERVIEW[f.lang].operations.notWritten : f.n(s.served), s.waiting > 0 ? `<span class="late">${f.n(s.waiting)}</span>` : f.n(0)]); };
  const by = (name: string, key: (c: Count) => string, first: (c: Count) => string, where: boolean) => { const groups = new Map<string, Count[]>(); for (const c of counts) { const k = key(c); groups.set(k, [...(groups.get(k) ?? []), c]); }
    return table(name, [name, ...(where ? [w.country] : []), ...heads], [...groups.values()].map((xs) => `<tr><th scope="row">${first(xs[0]!)}</th>${where ? cells([land(xs[0]!.country)]) : ''}${numbers(xs)}</tr>`).join('') + (where ? '' : `<tr class="sum"><th scope="row">${w.all}</th>${numbers(counts)}</tr>`)); };
  const place = (c: Count, name: string | null) => `${esc(name ?? '')}<span class="note"><bdi>${esc(c.area)}</bdi></span>`, more = (name: string, inner: string) => `<details class="closed"><summary>${name}${icon('chevron')}</summary>${inner}</details>`, id = (...xs: (string | null)[]) => JSON.stringify(xs);
  return `<div class="days"><label class="field" for="ov-days">${w.days}</label><select id="ov-days">${options(DAYS.map((d) => [String(d), w.lastDays(f.n(d), d)] as const), String(view.days))}</select></div>
    ${counts.length === 0 ? `<p class="none">${w.none}</p>` : `${by(w.country, (c) => c.country, (c) => land(c.country), false)}${by(w.area, (c) => id(c.country, c.area), (c) => `<bdi>${esc(c.area)}</bdi>`, true)}
    ${more(w.source, by(w.source, (c) => id(c.country, c.area, c.source), (c) => place(c, c.source), true))}${more(w.destination, by(w.destination, (c) => id(c.country, c.area, c.destination), (c) => place(c, c.destination ?? w.noDestination), true))}`}<p class="note">${w.hint}</p>`;
}
