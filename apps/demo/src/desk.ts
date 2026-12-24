import type { Status } from '@frd/domain';
import type { Report } from '../../../evals/suite.ts';
import { PLACES, type DemoRun, type PlaceKey } from './engine.ts';
import { DECISION_ICON, Fmt, SITE, button, docket, esc, icon } from '@frd/ui';
import type { Ui } from './ui.ts';
import { workspace } from './workspace.ts';

type Group = 'needs' | 'moving' | 'closed';
const GROUP: Record<Status, Group> = { CAPTURED: 'needs', NEEDS_INFO: 'needs', READ_BACK: 'needs', ON_HOLD: 'needs', IN_REVIEW: 'needs', OFFERED: 'moving', ACCEPTED: 'moving', CLAIMED: 'moving', PICKED_UP: 'moving', BLOCKED: 'closed', DECLINED: 'closed', RECEIVED: 'closed', REJECTED: 'closed', EXPIRED: 'closed', CANCELLED: 'closed' };
/** Approvals first, then holds, then what waits for the baker. */
const FIRST: Partial<Record<Status, number>> = { IN_REVIEW: 0, ON_HOLD: 1, OFFERED: 2, ACCEPTED: 3 };
const SHOWS: Status[] = ['IN_REVIEW', 'ON_HOLD', 'BLOCKED'];

/** The dispatcher's screen. It holds the same run objects as the walkthrough, so an action here is an action there. */
export function deskPage(ui: Ui, board: readonly DemoRun[], city: PlaceKey | 'all', rep: Report): string {
  const d = SITE[ui.lang].desk, page = new Fmt(ui), all = board.filter((r) => r.offer && (city === 'all' || r.place.key === city));
  const fmt = (r: DemoRun) => new Fmt({ lang: ui.lang, run: r }), rank = (r: DemoRun) => FIRST[r.offer!.status] ?? 5;
  const groupOf = (r: DemoRun): Group => (r.offer!.handover?.locked && r.offer!.status === 'CLAIMED' ? 'needs' : GROUP[r.offer!.status]);
  const row = (r: DemoRun) => {
    const f = fmt(r), o = r.offer!, all = o.confirmedBy ? o.lines : r.form, lines = o.charity ? all.filter((l) => o.charity!.quantities[l.lineId]) : all, dec = o.ruleReport?.decision;
    return `<li><button type="button" class="offer" data-act="pick" data-arg="${esc(r.no)}" aria-pressed="${r === ui.run}">
      <span class="no"><bdi dir="ltr">${esc(f.digits(String(r.no)))}</bdi></span><span class="what"><strong>${lines.map((l) => esc(f.item(l) + (l.quantity === null ? '' : f.sep + f.amount(f.moved(o, l))))).join('<br>')}</strong></span>
      <span class="where">${esc(r.place.donor[ui.lang])}<span class="note">${esc(r.place.city[ui.lang])}${f.sep}<time datetime="${esc(r.now)}"><bdi dir="ltr">${esc(f.time(r.now))}</bdi></time></span></span>
      <span class="state ${o.status === 'NEEDS_INFO' || !dec ? '' : dec.toLowerCase()}">${icon(dec ? DECISION_ICON[dec] : 'message')}${o.handover?.locked && o.status === 'CLAIMED' ? d.locked : d.status[o.status]}</span></button></li>`;
  };
  const group = (g: Group) => { const xs = all.filter((r) => groupOf(r) === g).sort((a, b) => rank(a) - rank(b));
    // What is finished stays one line, unless the selected offer is in it.
    if (g === 'closed') return `<details data-fold="closed" ${xs.includes(ui.run) ? 'open' : ''}><summary><h2 id="g-${g}">${d.groups[g]} <span class="note metric">${page.n(xs.length)}</span></h2>${icon('chevron')}</summary>${xs.length === 0 ? `<p class="none empty">${d.empty}</p>` : `<ul>${xs.map(row).join('')}</ul>`}</details>`;
    return `<section aria-labelledby="g-${g}"><h2 id="g-${g}">${d.groups[g]} <span class="note metric">${page.n(xs.length)}</span></h2>${xs.length === 0 ? `<p class="none empty">${d.empty}</p>` : `<ul>${xs.map(row).join('')}</ul>`}</section>`; };
  const cities: [PlaceKey | 'all', string][] = [['all', d.all], ...(Object.keys(PLACES) as PlaceKey[]).map((k) => [k, PLACES[k].city[ui.lang]] as [PlaceKey, string])];
  return `<section class="deskpage"><header class="intro"><h1>${d.title}</h1>${button('new', d.add)}
      <div class="cities" role="group" aria-label="${d.city}">${cities.map(([k, t]) => `<button type="button" data-act="city" data-arg="${k}" aria-pressed="${k === city}"><strong>${esc(t)}</strong></button>`).join('')}</div></header>
    <div class="queue"><div class="lists">${group('needs')}${group('moving')}${group('closed')}</div>${detail(ui)}</div>
    <details class="runs" data-fold="runs"><summary><h2>${d.moving}</h2>${icon('chevron')}</summary>${runs(all.filter((r) => ['CLAIMED', 'PICKED_UP', 'ACCEPTED', 'OFFERED'].includes(r.offer!.status)), ui)}</details>
    ${numbers(ui, board, rep, page)}</section>`;
}
function detail(ui: Ui): string {
  const d = SITE[ui.lang].desk, o = ui.run.offer;
  if (!o) return '';
  const own = SHOWS.includes(o.status) || (o.status === 'CLAIMED' && o.handover!.locked);
  const f = new Fmt(ui);
  return `<aside id="picked" aria-label="${d.choose}"><a class="link back" href="#dashboard" data-skip="g-needs">${d.back}</a>
    ${own ? workspace(ui) : `<section class="work" id="work"><h2 id="work-h" tabindex="-1">${d.status[o.status]}</h2><p>${d.waitingFor}</p></section>`}
    ${own ? `<details data-fold="paper"><summary>${f.s.docket.title}${icon('chevron')}</summary>${docket(ui)}</details>` : docket(ui)}
    <p class="walk">${button('walk', d.open, 'quiet')}</p></aside>`;
}
/** One bar per run, from now to the charity's closing time, with the pickup and the arrival marked. */
function runs(xs: DemoRun[], ui: Ui): string {
  const d = SITE[ui.lang].desk;
  if (xs.length === 0) return `<p class="none empty">${d.movingEmpty}</p>`;
  return `<ul>${xs.map((r) => {
    const f = new Fmt({ lang: ui.lang, run: r }), { s } = f, p = r.context().plan, o = r.offer!, picked = o.status === 'PICKED_UP';
    const from = Date.parse(r.now), to = Date.parse(p.receiverClosesAt!), at = (iso: string) => Math.max(0, Math.min(100, (100 * (Date.parse(iso) - from)) / (to - from))).toFixed(1);
    const arrive = r.arrival;
    return `<li><div><strong>${esc(r.place.donor[ui.lang])}</strong><span class="note">${d.status[o.status]}</span></div>
      <div class="bar" aria-hidden="true"><i style="inset-inline-start:0;width:${at(arrive)}%"></i>${picked ? '' : `<b style="inset-inline-start:${at(p.pickupAt)}%"></b>`}<b class="end" style="inset-inline-start:${at(arrive)}%"></b></div>
      <p>${picked ? '' : `${s.pickup} <time datetime="${esc(p.pickupAt)}"><bdi dir="ltr">${esc(f.time(p.pickupAt))}</bdi></time>${f.sep}`}${s.dropoff} <time datetime="${esc(arrive)}"><bdi dir="ltr">${esc(f.time(arrive))}</bdi></time>${f.sep}${s.closes} <time datetime="${esc(p.receiverClosesAt!)}"><bdi dir="ltr">${esc(f.time(p.receiverClosesAt!))}</bdi></time></p></li>`;
  }).join('')}</ul>`;
}
function numbers(ui: Ui, board: readonly DemoRun[], rep: Report, f: Fmt): string {
  const d = SITE[ui.lang].desk, sum = (xs: readonly DemoRun[]) => xs.reduce((n, r) => n + (r.trace?.totalCostMicroUsd ?? 0), 0);
  const line = (name: string, xs: readonly DemoRun[], tag = 'td') => { const count = (x: string) => xs.filter((r) => r.offer?.ruleReport?.decision === x).length; return `<tr class="${tag === 'th' ? 'sum' : ''}"><th scope="row">${name}</th><td>${f.n(xs.length)}</td>${(['ALLOW', 'HOLD', 'BLOCK'] as const).map((k) => `<td>${f.n(count(k))}</td>`).join('')}<td>${f.n(sum(xs))}</td></tr>`; };
  const offers = board.filter((r) => r.trace), met = rep.metrics.all.filter((m) => m.pass).length;
  return `<details class="numbers" data-fold="numbers"><summary><h2>${d.numbers}</h2>${icon('chevron')}</summary><div class="scroll" tabindex="0" role="region" aria-label="${d.numbers}"><table><thead><tr><th scope="col">${d.place}</th><th scope="col">${d.offers}</th>${(['ALLOW', 'HOLD', 'BLOCK'] as const).map((k) => `<th scope="col">${f.s.decision[k]}</th>`).join('')}<th scope="col">${d.cost}</th></tr></thead><tbody>
    ${(Object.keys(PLACES) as PlaceKey[]).map((k) => line(esc(PLACES[k].city[ui.lang]), offers.filter((r) => r.place.key === k))).join('')}${line(d.total, offers, 'th')}</tbody></table></div>
    <p class="note">${f.s.trace.simulated}. ${d.perOffer}: ${f.n(Math.round(sum(offers) / Math.max(1, offers.length)))} ${f.s.trace.micro}.</p>
    <p>${d.tests}: ${d.testsMet(f.n(met), f.n(rep.metrics.all.length))}. <a class="link" href="#results">${SITE[ui.lang].allResults}</a></p></details>`;
}
