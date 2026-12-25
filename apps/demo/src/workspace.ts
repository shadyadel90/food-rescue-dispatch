import { allowedLineIds, describeWarning, formatDistance, MAX_CODE_ATTEMPTS, type PhotoObservation, type Role } from '@frd/domain';
import { asking, button, cap, correct, dot, esc, Fmt, icon, numberBox, options, passedRules, readBackText, resolver, RING_ICON, ruleRows, yesNo } from '@frd/ui';
import { PLACES, SCENARIOS, type PlaceKey } from './engine.ts';
import type { Ui } from './ui.ts';

/** Which of the eight steps the run is on. 8 means it ended. */
export function stepOf(ui: Ui): number {
  const o = ui.run.offer;
  if (!o) return 0;
  if (ui.run.editing) return 1;
  switch (o.status) {
    case 'CAPTURED': case 'NEEDS_INFO': case 'READ_BACK': return 1;
    case 'ON_HOLD': case 'BLOCKED': return 2;
    case 'IN_REVIEW': return ui.run.sent ? 3 : 2;
    case 'OFFERED': return 4;
    case 'ACCEPTED': return 5;
    case 'CLAIMED': return 6;
    case 'PICKED_UP': return 7;
    default: return 8;
  }
}
const ACTOR: [Role | 'system', ...string[]][] = [['donor'], ['donor'], ['system'], ['dispatcher'], ['charity'], ['volunteer'], ['volunteer'], ['charity']];

/** `h` is the level of the heading: the walkthrough is a page of its own, and the desk holds the same work beside its list. */
export function workspace(ui: Ui, h: 1 | 2 = 1): string {
  level = h;
  const f = new Fmt(ui), at = stepOf(ui), who = ACTOR[at]?.[0];
  const body = [compose, readBack, check, review, charity, volunteer, handover, receipt, ended][at]!(ui, f);
  const role = h === 1 && at > 2 && who && who !== 'system' ? `<p class="acting">${f.s.acting(f.s.who[who])}</p>` : '';
  return `<section class="work" id="work" aria-labelledby="work-h">${role}${ui.error ? `<p class="error" role="alert">${icon('warn')}${esc(ui.error)}</p>` : ''}${body}</section>`;
}
let level: 1 | 2 = 1;
const title = (t: string) => `<h${level} id="work-h" tabindex="-1">${esc(t)}</h${level}>`;
/** The one action of the screen. On a phone it sits on glass at the bottom. */
const actions = (...xs: string[]) => `<div class="actions bar">${xs.join('')}</div>`;

function compose(ui: Ui, f: Fmt): string {
  const { s } = f, { run } = ui;
  if (run.notAnOffer) return `${title(s.notOffer)}<p>${s.notOfferHint}</p>${actions(button('again', s.another, 'main'))}`;
  return `${title(s.leftToday)}
    <label class="sr" for="message">${s.messageLabel}</label><textarea id="message" rows="3" dir="auto" maxlength="600">${esc(run.message)}</textarea>
    ${run.photos.length === 0 ? '' : `<div class="photos">${run.photos.map((p) => photo(p, f)).join('')}</div>`}
    ${actions(`<button type="button" class="main" data-act="read" ${ui.busy ? 'disabled' : ''}>${ui.busy ? s.reading : s.read}</button>`)}
    <details class="another" data-fold="another"><summary>${s.tryAnother}${icon('chevron')}</summary>
      <div class="cities" role="group" aria-label="${s.place}">${(Object.keys(PLACES) as PlaceKey[]).map((k) => `<button type="button" data-act="place" data-arg="${k}" aria-pressed="${k === run.place.key}">${esc(PLACES[k].city[ui.lang])}</button>`).join('')}</div>
      <div class="samples" role="radiogroup" aria-label="${s.samplesTitle}">${SCENARIOS[run.place.key].map((x) => `<label><input type="radio" name="sample" id="sample-${x.id}" value="${x.id}" ${x.id === ui.sample ? 'checked' : ''}><span>${s.samples[x.id]}</span></label>`).join('')}</div>
      <div class="fault"><label for="fault">${s.fault}</label><select id="fault">${options(Object.entries(s.faults), run.fault ?? 'none')}</select></div></details>`;
}
/** Drawn, not photographed. The reader never sees a picture here, only the typed note behind it. */
function photo(p: PhotoObservation, f: Fmt): string {
  const { s } = f, cap = `<figcaption>${s.photos}: ${s.photo[p.kind]}</figcaption>`;
  if (p.kind !== 'product') return `<figure class="shot ${esc(p.kind)}"><div><p dir="auto" class="${p.readable ? '' : 'smudge'}">${p.readable ? esc(p.text) : s.unreadable}</p></div>${cap}</figure>`;
  const n = Math.min(p.count ?? 12, 24), cols = Math.min(n, 6), mould = p.suspectedSpoilage.length > 0;
  const loaves = Array.from({ length: n }, (_, i) => { const x = 8 + (i % cols) * 24, y = 8 + Math.floor(i / cols) * 17; return `<rect x="${x}" y="${y}" width="20" height="12" rx="6"/><path d="M${x + 6} ${y + 3}l2 6M${x + 12} ${y + 3}l2 6"/>${mould && i === 7 ? `<circle cx="${x + 11}" cy="${y + 6}" r="3.4" class="spot"/>` : ''}`; }).join('');
  const alt = mould ? s.mouldSpot : p.count !== null ? f.n(p.count) : s.photo.product;
  return `<figure class="shot product"><div><svg viewBox="0 0 ${cols * 24 + 12} ${Math.ceil(n / cols) * 17 + 12}" role="img" aria-label="${esc(alt)}">${loaves}</svg></div><figcaption>${s.photos}: ${esc(alt)}</figcaption></figure>`;
}

/** What follows the last question. The demo and the listener for typing both draw it. */
export const confirmPart = (f: Fmt): string => actions(button('confirm', f.s.confirm, 'main'));
function readBack(ui: Ui, f: Fmt): string {
  const { s } = f, { run } = ui, failed = run.extraction === null;
  const warnings = run.offer!.warnings.filter((w) => w.resolvedBy === null);
  return `${title(failed ? s.failed : s.readback)}${failed ? `<p>${s.failedHint}</p>` : ''}<div id="said" aria-live="polite">${readBackText(ui)}</div>
    ${warnings.length > 0 ? `<ul class="warnings">${warnings.map((w) => `<li>${dot('hold', esc(cap(describeWarning(w, f.lang))))}</li>`).join('')}</ul>` : ''}
    <div id="ask" tabindex="-1">${asking(ui, confirmPart(f))}</div>
    <p class="fill">${button('fill', s.fill, 'quiet')}</p>${correct(ui)}`;
}
function check(ui: Ui, f: Fmt): string {
  const { s } = f, o = ui.run.offer!, r = o.ruleReport!, open = o.warnings.filter((w) => w.resolvedBy === null);
  const nameOf = (id: string | null) => (id && o.lines.length > 1 ? `${f.sep}${f.item(o.lines.find((l) => l.lineId === id)!)}` : '');
  const quality = r.results.some((x) => x.reason === 'date_quality_check');
  const acts = o.status === 'IN_REVIEW' ? [button('send', s.toDispatcher, 'main'), button('edit', s.changeFacts)] : o.status === 'BLOCKED' ? [button('again', s.again, 'main')] : [button('edit', s.changeFacts, 'main')];
  return `<div class="ring ${r.decision.toLowerCase()}">${icon(RING_ICON[r.decision])}</div>${title(s.decided[r.decision])}<p>${r.decision === 'ALLOW' && r.results.every((x) => x.outcome === 'PASS') ? `${s.allPassed(f.n(passedRules(r.results).length))} ` : ''}${s.explain[r.decision]}</p>
    ${o.lines.length > 1 ? `<ul class="split">${r.lines.map((l) => `<li>${esc(f.item(o.lines.find((x) => x.lineId === l.lineId)!))} ${dot(l.decision, s.lineOut[l.decision])}</li>`).join('')}</ul>` : ''}
    ${r.decision === 'ALLOW' && o.lines.length === 1 ? actions(...acts) : ''}${ruleRows(r.results, f, nameOf)}
    ${o.status === 'ON_HOLD' && (open.length > 0 || quality) ? `<div class="settle">${open.map((w) => resolver(w, f)).join('')}${quality ? `<div><p>${s.quality}</p>${button('quality', s.qualityOk, 'plain', undefined, 'yes')}${button('quality', s.qualityBad, 'plain', undefined, 'no')}</div>` : ''}</div>` : ''}
    ${r.decision === 'ALLOW' && o.lines.length === 1 ? '' : actions(...acts)}<p class="note">${packCite(f, r.packId, r.packVersion)}</p>`;
}
const travelling = (ui: Ui, f: Fmt) => { const o = ui.run.offer!, ids = o.charity ? Object.keys(o.charity.quantities) : allowedLineIds(o); return o.lines.filter((l) => ids.includes(l.lineId)).map((l) => ({ l, max: o.charity?.quantities[l.lineId] ?? l.quantity!, text: `${f.item(l)}${f.sep}${f.amount({ ...l, quantity: o.charity?.quantities[l.lineId] ?? l.quantity })}` })); };
const goods = (ui: Ui, f: Fmt, head: string) => `<dl class="plan"><div><dt>${head}</dt><dd>${travelling(ui, f).map((x) => esc(x.text)).join('<br>')}</dd></div>`;
const when = (iso: string, text: string) => `<time datetime="${esc(iso)}"><bdi dir="ltr">${esc(text)}</bdi></time>`;
const packCite = (f: Fmt, id: string, version: string) => esc(f.s.pack(id, version)).replace(esc(id), `<bdi dir="ltr" class="rule-id">${esc(id)}</bdi>`).replace(esc(version), `<bdi dir="ltr" class="metric">${esc(version)}</bdi>`);

function review(ui: Ui, f: Fmt): string {
  const { s } = f, orders = ui.run.extraction?.suspectedInstructions ?? [], closes = ui.run.context().plan.receiverClosesAt!, drop = ui.run.plan.dropoffAt;
  return `${title(travelling(ui, f).map((x) => x.text).join(f.lang === 'ar' ? '، ' : ', '))}<p>${s.dropoff} ${when(drop, f.at(drop, ui.run.now))}${f.sep}${f.low(s.closes)} ${when(closes, f.at(closes, ui.run.now))}</p>
    ${orders.length > 0 ? `<div class="orders"><p>${dot('hold', s.flagged)}</p><q dir="auto">${esc(orders.join(' '))}</q><p class="note">${s.flaggedNote}</p></div>` : ''}
    ${ui.run.needsColleague ? `<p>${s.colleague}</p>` : ''}${actions(button('approve', s.approve, 'main'), button('wait', s.wait, 'quiet'))}<p class="note">${s.approveHint}</p>`;
}
function charity(ui: Ui, f: Fmt): string {
  const { s } = f, xs = travelling(ui, f);
  return `${title(s.accepting)}<p>${s.dropoff} ${when(ui.run.plan.dropoffAt, f.time(ui.run.plan.dropoffAt))}</p>
    <div class="counts">${xs.map((x) => `<div><label for="take-${x.l.lineId}">${esc(f.item(x.l))}</label>${numberBox(`take-${x.l.lineId}`, x.max, f)}</div>`).join('')}</div>
    ${actions(button('accept', s.accept, 'main'), button('accept-part', s.acceptPart), button('decline', s.decline))}`;
}
function volunteer(ui: Ui, f: Fmt): string {
  const { s } = f, p = ui.run.plan, pl = ui.run.place;
  return `${title(s.claim)}<div class="route"><span>${icon('store')}<strong>${esc(pl.donor[f.lang])}</strong>${s.pickup} ${when(p.pickupAt, f.time(p.pickupAt))}</span><span class="way">${formatDistance(p.meters, pl.key, f.locale)}</span><span>${icon('hand')}<strong>${esc(pl.receiver[f.lang])}</strong>${s.dropoff} ${when(p.dropoffAt, f.time(p.dropoffAt))}</span></div>
    ${goods(ui, f, s.travels)}<div><dt>${s.closes}</dt><dd>${when(ui.run.context().plan.receiverClosesAt!, f.time(ui.run.context().plan.receiverClosesAt!))}</dd></div></dl>${actions(button('claim', s.claim, 'main'))}`;
}
function handover(ui: Ui, f: Fmt): string {
  const { s } = f, h = ui.run.offer!.handover!;
  const phone = `<div class="phone"><p>${icon('phone')}${s.codeOnPhone}</p><output dir="ltr" class="pin"><bdi dir="ltr">${esc(f.digits(ui.run.code ?? ''))}</bdi></output><p class="note">${s.codeHint}</p></div>`;
  if (h.locked) return `${title(s.handover)}<p>${s.locked}</p>${actions(button('reissue', s.reissue, 'main'))}`;
  return `${title(s.handover)}<div class="door">${phone}<div>
      <label class="field" for="code">${s.code}</label><input id="code" class="code" inputmode="numeric" autocomplete="off" maxlength="4" dir="ltr" ${h.attempts > 0 ? 'aria-describedby="left" aria-invalid="true"' : ''}>
      ${h.attempts > 0 ? `<p id="left" class="bad">${s.wrong(f.n(MAX_CODE_ATTEMPTS - h.attempts))}</p>` : ''}
      <div class="counts">${travelling(ui, f).map((x) => `<div><label for="got-${x.l.lineId}">${esc(s.count(f.item(x.l)))}</label>${numberBox(`got-${esc(x.l.lineId)}`, ui.run.door.counts[x.l.lineId] ?? x.max, f)}</div>`).join('')}</div></div></div>
    <div class="asks">${yesNo('door.torn', s.torn, ui.run.door.torn, f)}${yesNo('door.spoil', s.doorSpoil, ui.run.door.spoil, f)}</div>${actions(button('handover', s.handover, 'main'))}`;
}
function receipt(ui: Ui, f: Fmt): string {
  const { s } = f, h = ui.run.offer!.handover!;
  const got = travelling(ui, f).map((x) => `${f.item(x.l)}${f.sep}${f.amount({ ...x.l, quantity: h.counts![x.l.lineId]! })}`);
  return `${title(s.receiptAsk)}<dl class="plan"><div><dt>${s.carried}</dt><dd>${got.map(esc).join('<br>')}</dd></div><div><dt>${s.dropoff}</dt><dd>${when(ui.run.arrival, f.time(ui.run.arrival))}</dd></div></dl>${actions(button('receive', s.received, 'main', undefined, 'received'), button('receive', s.refused, 'quiet', undefined, 'rejected'))}`;
}
function ended(ui: Ui, f: Fmt): string { return `${title(f.s.done[ui.run.offer!.status] ?? '')}<p>${f.s.doneHint}</p>${actions(button('again', f.s.again, 'main'))}`; }
