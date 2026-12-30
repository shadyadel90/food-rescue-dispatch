import { allowedLineIds, describeWarning, formatDistance, FOOD_KINDS, MAX_CODE_ATTEMPTS, type PhotoObservation } from '@frd/domain';
import { ARRIVAL, arrivalNote, arriveForm, receiptForm, reviewBox, SITE, button, cap, DECISION_ICON, esc, Fmt, icon, lineForm, crate, numberBox, options, pin, readBackText, resolver, ruleRows, stepper, takeButton, verdict, yesNo, type IconName } from '@frd/ui';
import { SCENARIOS } from './engine.ts';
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
/** Where the run is on the rail. A run that stopped early stays on the step where it stopped. */
function railStep(ui: Ui): { at: number; stopped: boolean } {
  const o = ui.run.offer, last = o?.events.at(-1)?.type;
  if (o?.status === 'BLOCKED') return { at: last === 'approval_refused' ? 3 : last === 'pickup_refused' ? 6 : 2, stopped: true };
  if (o?.status === 'DECLINED') return { at: 4, stopped: true };
  if (o?.status === 'REJECTED') return { at: 7, stopped: true };
  return { at: stepOf(ui), stopped: false };
}
const ACTOR: [keyof ReturnType<typeof whoIcons>, ...string[]][] = [['donor'], ['donor'], ['system'], ['dispatcher'], ['charity'], ['volunteer'], ['volunteer'], ['charity']];
const whoIcons = () => ({ donor: 'store', system: 'shield', dispatcher: 'headset', charity: 'hand', volunteer: 'bike' }) satisfies Record<string, IconName>;

export function rail(ui: Ui): string {
  const f = new Fmt(ui), { at, stopped } = railStep(ui);
  return `<nav class="rail" aria-label="${esc(f.s.views.run)}"><p>${f.s.stepOf(f.n(Math.min(at + 1, 8)), f.n(8))}</p><ol>${f.s.steps.map((t, i) => `<li class="${i < at ? 'past' : i === at ? (stopped ? 'now stop' : 'now') : ''}" ${i === at ? 'aria-current="step"' : ''}><span>${i < at ? icon('check') : f.n(i + 1)}</span>${t}</li>`).join('')}</ol></nav>`;
}

export function workspace(ui: Ui): string {
  const f = new Fmt(ui), at = stepOf(ui), arriving = ui.run.offer?.status === 'PICKED_UP' && !!ui.run.offer.arrivalCode && !ui.run.offer.arrival, who = arriving ? 'volunteer' : ACTOR[at]?.[0];
  const body = [compose, readBack, check, review, charity, volunteer, handover, receipt, ended][at]!(ui, f);
  const role = who && who !== 'system' ? `<p class="acting">${icon(whoIcons()[who])}${f.s.acting(f.s.who[who])}</p>` : '';
  return `<section class="work" id="work" aria-labelledby="work-h">${role}${ui.error ? `<p class="error" role="alert">${icon('warn')}${esc(ui.error)}</p>` : ''}${body}</section>`;
}
const title = (t: string) => `<h2 id="work-h" tabindex="-1">${esc(t)}</h2>`;
const actions = (...xs: string[]) => `<div class="actions">${xs.join('')}</div>`;

function compose(ui: Ui, f: Fmt): string {
  const { s } = f, { run } = ui, h = SITE[f.lang];
  if (run.notAnOffer) return `${title(s.notOffer)}<p>${s.notOfferHint}</p>${actions(button('again', s.another, 'main', 'restart'))}`;
  const kinds = `${title(h.kindAsk)}
    <div class="samples kinds" role="radiogroup" aria-labelledby="work-h">${FOOD_KINDS.map((k) => `<label><input type="radio" name="kind" id="kind-${k}" value="${k}" ${k === ui.kind ? 'checked' : ''}><span>${h.kind[k]}</span></label>`).join('')}</div>`;
  return `${kinds}
    <label class="field" for="message">${s.messageLabel}</label><textarea id="message" rows="4" dir="auto" maxlength="600">${esc(run.message)}</textarea>
    ${ui.busy ? `<div class="ghosts" aria-hidden="true"><i></i><i></i></div>` : ''}
    ${actions(`<button type="button" class="main" data-act="read" ${ui.busy ? 'disabled' : ''}>${ui.busy ? s.reading : s.read}</button>`)}
    ${ui.kind !== 'dry_bakery' ? '' : `<details class="fold" id="more"><summary>${h.examples}${icon('chevron')}</summary>
    <div class="samples" role="radiogroup" aria-label="${s.samplesTitle}">${SCENARIOS[run.place.key].map((x) => `<label><input type="radio" name="sample" id="sample-${x.id}" value="${x.id}" ${x.id === ui.sample ? 'checked' : ''}><span>${s.samples[x.id]}</span></label>`).join('')}</div>
    <div class="photos">${run.photos.length === 0 ? `<p class="note empty">${s.noPhotos}</p>` : run.photos.map((p) => photo(p, f)).join('')}</div>
    <div class="fault"><label class="field" for="fault">${s.fault}</label><select id="fault">${options(Object.entries(s.faults), run.fault ?? 'none')}</select><p class="note">${s.faultHint}</p></div></details>`}`;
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

function readBack(ui: Ui, f: Fmt): string {
  const { s } = f, h = SITE[f.lang], { run } = ui, failed = run.extraction === null;
  const warnings = run.offer!.warnings.filter((w) => w.resolvedBy === null);
  return `${title(failed ? s.failed : s.readback)}${failed ? `<p>${s.failedHint}</p>` : ''}<div id="said" aria-live="polite">${readBackText(ui)}</div>
    ${warnings.length > 0 ? `<ul class="warnings">${warnings.map((w) => `<li>${icon('warn')}${esc(cap(describeWarning(w, f.lang)))}</li>`).join('')}</ul>` : ''}
    <div id="ask"><p id="ask-no" class="sr"></p>${run.form.map((l, i) => lineForm(ui, f, l, i)).join('')}</div>
    ${actions(button('next', h.next, 'main'), button('confirm', s.confirm, 'main', 'check'), button('previous', h.previous), button('all', h.all))}
    <div class="fill">${button('fill', s.fill, 'quiet', 'clipboard')}<p class="note">${s.fillHint}</p></div>`;
}
function check(ui: Ui, f: Fmt): string {
  const { s } = f, o = ui.run.offer!, r = o.ruleReport!, open = o.warnings.filter((w) => w.resolvedBy === null);
  const nameOf = (id: string | null) => (id && o.lines.length > 1 ? `${f.sep}${f.item(o.lines.find((l) => l.lineId === id)!)}` : '');
  const acts = o.status === 'IN_REVIEW' ? [button('send', s.toDispatcher, 'main', 'headset'), button('edit', s.changeFacts)] : o.status === 'BLOCKED' ? [button('again', s.again, 'main', 'restart'), button('view', s.rules.attacksTitle, 'quiet', undefined, 'rules')] : [button('edit', s.changeFacts, reviewBox(o, f) ? 'quiet' : 'main', 'clipboard')];
  return `<div class="ruling ${r.decision.toLowerCase()}">${r.decision === 'ALLOW' ? crate() : icon(DECISION_ICON[r.decision])}${title(s.decided[r.decision])}<p>${s.explain[r.decision]}</p></div>
    ${o.lines.length > 1 ? `<ul class="split">${r.lines.map((l) => `<li>${verdict(l.decision, f)} ${esc(f.item(o.lines.find((x) => x.lineId === l.lineId)!))}${f.sep}${s.lineOut[l.decision]}</li>`).join('')}</ul>` : ''}
    ${ruleRows(r.results, f, nameOf, false)}
    ${o.status === 'ON_HOLD' ? `<div class="settle"><h3>${s.whatNext}</h3>${open.map((w) => resolver(w, f)).join('')}${reviewBox(o, f)}${actions(...acts)}</div>` : actions(...acts)}
    <p class="note">${packCite(f, r.packId, r.packVersion)}</p>`;
}
const travelling = (ui: Ui, f: Fmt) => { const o = ui.run.offer!, ids = o.charity ? Object.keys(o.charity.quantities) : allowedLineIds(o); return o.lines.filter((l) => ids.includes(l.lineId)).map((l) => ({ l, max: o.charity?.quantities[l.lineId] ?? l.quantity!, text: `${f.item(l)}${f.sep}${f.amount({ ...l, quantity: o.charity?.quantities[l.lineId] ?? l.quantity })}` })); };
const goods = (ui: Ui, f: Fmt, head: string) => `<dl class="plan"><div><dt>${head}</dt><dd>${travelling(ui, f).map((x) => esc(x.text)).join('<br>')}</dd></div>`;
const when = (iso: string, text: string) => `<time datetime="${esc(iso)}"><bdi dir="ltr">${esc(text)}</bdi></time>`;
const packCite = (f: Fmt, id: string, version: string) => esc(f.s.pack(id, version)).replace(esc(id), `<bdi dir="ltr" class="rule-id">${esc(id)}</bdi>`).replace(esc(version), `<bdi dir="ltr" class="metric">${esc(version)}</bdi>`);

function review(ui: Ui, f: Fmt): string {
  const { s } = f, orders = ui.run.extraction?.suspectedInstructions ?? [];
  return `${title(s.approve)}${goods(ui, f, s.travels)}<div><dt>${s.clock}</dt><dd>${when(ui.run.now, f.time(ui.run.now))}</dd></div><div><dt>${s.dropoff}</dt><dd>${when(ui.run.plan.dropoffAt, f.at(ui.run.plan.dropoffAt, ui.run.now))}</dd></div><div><dt>${s.closes}</dt><dd>${when(ui.run.context().plan.receiverClosesAt!, f.at(ui.run.context().plan.receiverClosesAt!, ui.run.now))}</dd></div></dl>
    ${orders.length > 0 ? `<div class="orders"><p>${icon('warn')}<strong>${s.flagged}</strong></p><q dir="auto">${esc(orders.join(' '))}</q><p class="note">${s.flaggedNote}</p></div>` : ''}
    <p>${s.approveHint}${ui.run.needsColleague ? ` ${s.colleague}` : ''}</p>${actions(button('approve', s.approve, 'main', 'check'), button('wait', s.wait, 'quiet', 'clock'))}<p class="note">${s.waitHint}</p>`;
}
function charity(ui: Ui, f: Fmt): string {
  const { s } = f, xs = travelling(ui, f);
  return `${title(s.accepting)}${goods(ui, f, s.travels)}<div><dt>${s.dropoff}</dt><dd>${when(ui.run.plan.dropoffAt, f.time(ui.run.plan.dropoffAt))}</dd></div></dl>
    <div class="counts">${xs.map((x) => `<div><label for="take-${x.l.lineId}">${esc(f.item(x.l))}</label>${stepper(`take-${x.l.lineId}`, x.max, x.max, f)}</div>`).join('')}</div>
    ${actions(takeButton(true, f), button('decline', s.decline))}`;
}
function volunteer(ui: Ui, f: Fmt): string {
  const { s } = f, p = ui.run.plan, pl = ui.run.place;
  return `${title(s.claim)}<div class="route"><span>${icon('store')}<strong>${esc(pl.donor[f.lang])}</strong>${s.pickup} ${when(p.pickupAt, f.time(p.pickupAt))}</span><span class="way">${formatDistance(p.meters, pl.key, f.locale)}</span><span>${icon('hand')}<strong>${esc(pl.receiver[f.lang])}</strong>${s.dropoff} ${when(p.dropoffAt, f.time(p.dropoffAt))}</span></div>
    ${goods(ui, f, s.travels)}<div><dt>${s.closes}</dt><dd>${when(ui.run.context().plan.receiverClosesAt!, f.time(ui.run.context().plan.receiverClosesAt!))}</dd></div></dl>${actions(button('claim', s.claim, 'main', 'bike'))}`;
}
function handover(ui: Ui, f: Fmt): string {
  const { s } = f, h = ui.run.offer!.handover!;
  const phone = `<div class="phone"><p>${icon('phone')}${s.codeOnPhone}</p><output dir="ltr" class="pin"><bdi dir="ltr">${pin(ui.run.code ?? '', f)}</bdi></output><p class="note">${s.codeHint}</p></div>`;
  if (h.locked) return `${title(s.handover)}<p>${s.locked}</p>${actions(button('reissue', s.reissue, 'main', 'headset'))}`;
  return `${title(s.handover)}<div class="door">${phone}<div>
      <label class="field" for="code">${s.code}</label><input id="code" class="code" inputmode="numeric" autocomplete="off" maxlength="4" dir="ltr" ${h.attempts > 0 ? 'aria-describedby="left" aria-invalid="true"' : ''}>
      ${h.attempts > 0 ? `<p id="left" class="bad">${s.wrong(f.n(MAX_CODE_ATTEMPTS - h.attempts))}</p>` : ''}
      <div class="counts">${travelling(ui, f).map((x) => `<div><label for="got-${x.l.lineId}">${esc(s.count(f.item(x.l)))}</label>${numberBox(`got-${esc(x.l.lineId)}`, ui.run.door.counts[x.l.lineId] ?? x.max, f)}</div>`).join('')}</div></div></div>
    <div class="asks">${yesNo('door.torn', s.torn, ui.run.door.torn, f)}${yesNo('door.spoil', s.doorSpoil, ui.run.door.spoil, f)}</div>${actions(button('handover', s.handover, 'main', 'check'))}`;
}
/** The volunteer is at the second door. The destination's phone shows the code, as the donor's did. */
function arriving(ui: Ui, f: Fmt): string {
  const o = ui.run.offer!, w = ARRIVAL[f.lang];
  if (o.arrivalCode!.locked) return `${title(w.atDoor)}<p>${w.lockedVolunteer}</p>${actions(button('reissue-arrival', f.s.reissue, 'main', 'headset'))}`;
  return `${title(w.atDoor)}<div class="door"><div class="phone"><p>${icon('phone')}${w.codeTitle}</p><output dir="ltr" class="pin"><bdi dir="ltr">${pin(ui.run.arrivalCode ?? '', f)}</bdi></output><p class="note">${w.codeTell}</p></div><div>${arriveForm(o, f)}</div></div>
    <dl class="plan"><div><dt>${f.s.dropoff}</dt><dd>${when(ui.run.arrival, f.at(ui.run.arrival, ui.run.now))}</dd></div></dl>${actions(button('longer', w.longer, 'quiet', 'clock'))}<p class="note">${w.longerHint}</p>`;
}
function receipt(ui: Ui, f: Fmt): string {
  if (ui.run.offer!.arrivalCode && !ui.run.offer!.arrival) return arriving(ui, f);
  const { s } = f, h = ui.run.offer!.handover!;
  const got = travelling(ui, f).map((x) => `${f.item(x.l)}${f.sep}${f.amount({ ...x.l, quantity: h.counts![x.l.lineId]! })}`);
  return `${title(s.receiptAsk)}<dl class="plan"><div><dt>${s.carried}</dt><dd>${got.map(esc).join('<br>')}</dd></div><div><dt>${s.dropoff}</dt><dd>${when(ui.run.arrival, f.at(ui.run.arrival, ui.run.now))}</dd></div></dl>${receiptForm(ui.run.offer!, f, ui.run.offer!.arrival?.report.results ?? [], ui.run.door.typed ?? {}, !!ui.run.door.refusing)}`;
}
function ended(ui: Ui, f: Fmt): string { const got = ui.run.offer!.status === 'RECEIVED'; return `<div class="ruling ${got ? 'allow' : 'hold'}">${icon(got ? 'check' : 'circlePause')}${title(f.s.done[ui.run.offer!.status] ?? '')}<p>${f.s.doneHint}</p></div>${arrivalNote(ui.run.offer!, f, ui.run.now)}${actions(button('again', f.s.again, 'main', 'restart'))}`; }
