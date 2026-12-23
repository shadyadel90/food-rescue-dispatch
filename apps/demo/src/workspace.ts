import { addDays, allowedLineIds, formatDistance, FILLINGS, ITEM_CODES, localParts, MAX_CODE_ATTEMPTS, packForCountry, UNITS, zonedToUtc, type DateKind, type LineFacts, type PhotoObservation, type RuleResult, type Warning } from '@frd/domain';
import { describeResult, describeWarning } from '@frd/domain';
import { SCENARIOS } from './engine.ts';
import { RULE_ORDER } from './strings.ts';
import { button, DECISION_ICON, esc, Fmt, icon, numberBox, options, verdict, western, yesNo, type IconName, type Ui } from './view.ts';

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
  const f = new Fmt(ui), at = stepOf(ui), who = ACTOR[at]?.[0];
  const body = [compose, readBack, check, review, charity, volunteer, handover, receipt, ended][at]!(ui, f);
  const role = who && who !== 'system' ? `<p class="acting">${icon(whoIcons()[who])}${f.s.acting(f.s.who[who])}</p>` : '';
  return `<section class="work" id="work" aria-labelledby="work-h">${role}${ui.error ? `<p class="error">${icon('warn')}${esc(ui.error)}</p>` : ''}${body}</section>`;
}
const title = (t: string) => `<h2 id="work-h" tabindex="-1">${esc(t)}</h2>`;
const actions = (...xs: string[]) => `<div class="actions">${xs.join('')}</div>`;

function compose(ui: Ui, f: Fmt): string {
  const { s } = f, { run } = ui;
  if (run.notAnOffer) return `${title(s.notOffer)}<p>${s.notOfferHint}</p>${actions(button('again', s.another, 'main', 'restart'))}`;
  return `${title(s.samplesTitle)}
    <div class="samples" role="radiogroup" aria-labelledby="work-h">${SCENARIOS[run.place.key].map((x) => `<label><input type="radio" name="sample" id="sample-${x.id}" value="${x.id}" ${x.id === ui.sample ? 'checked' : ''}><span>${s.samples[x.id]}</span></label>`).join('')}</div>
    <label class="field" for="message">${s.messageLabel}</label><textarea id="message" rows="3" dir="auto" maxlength="600">${esc(run.message)}</textarea>
    <div class="photos">${run.photos.length === 0 ? `<p class="note">${s.noPhotos}</p>` : run.photos.map((p) => photo(p, f)).join('')}</div>
    <div class="fault"><label class="field" for="fault">${s.fault}</label><select id="fault">${options(Object.entries(s.faults), run.fault ?? 'none')}</select><p class="note">${s.faultHint}</p></div>
    ${actions(`<button type="button" class="main" data-act="read" ${ui.busy ? 'disabled' : ''}>${icon('scan')}${ui.busy ? s.reading : s.read}</button>`)}`;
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

const ASK = ['packaged', 'needsChilling', 'packagingDamaged', 'leftUnattended', 'servedBefore', 'homeMade'] as const;
export function readBackText(ui: Ui): string {
  const f = new Fmt(ui), { run } = ui;
  const said = run.form.filter((l) => l.itemCode !== null).map((l) => [f.item(l), l.quantity === null && l.unit === null ? '' : f.amount(l), l.bakedAt ? f.low(`${f.s.docket.baked} ${f.low(f.dayTime(l.bakedAt, run.now))}`) : '', l.fillings ? f.low(f.fillings(l)) : ''].filter(Boolean).join(f.sep));
  const need = run.questions.filter((q) => { const l = run.form.find((x) => x.lineId === q.lineId); return l && (q.field === 'labelPhoto' ? l.printedDate?.kind === 'unreadable' : l[q.field] === null); });
  const names = [...new Set(need.map((q) => f.c.field[q.field]!.toLowerCase()))];
  return `${said.map((x) => `<p class="said">${esc(x)}.</p>`).join('')}${names.length > 0 ? `<p class="need">${esc(f.s.stillNeed(f.list(names)))}</p>` : said.length > 0 ? `<p>${f.s.right}</p>` : ''}`;
}
function readBack(ui: Ui, f: Fmt): string {
  const { s } = f, { run } = ui, failed = run.extraction === null;
  const warnings = run.offer!.warnings.filter((w) => w.resolvedBy === null);
  return `${title(failed ? s.failed : s.readback)}${failed ? `<p>${s.failedHint}</p>` : ''}<div id="said" aria-live="polite">${readBackText(ui)}</div>
    ${warnings.length > 0 ? `<ul class="warnings">${warnings.map((w) => `<li>${icon('warn')}${esc(cap(describeWarning(w, f.lang)))}</li>`).join('')}</ul>` : ''}
    <div class="fill">${button('fill', s.fill, 'quiet', 'clipboard')}<p class="note">${s.fillHint}</p></div>
    ${run.form.map((l, i) => lineForm(ui, f, l, i)).join('')}
    ${actions(button('confirm', s.confirm, 'main', 'check'))}`;
}
const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
function lineForm(ui: Ui, f: Fmt, l: LineFacts, i: number): string {
  const { s, c } = f, id = esc(l.lineId), x = ui.run.extraction?.lines[i], codes = packForCountry(ui.run.place.key).allergenScheme.codes;
  const heard = (e: string | null | undefined) => (e ? `<span class="heard" dir="auto">${esc(s.heard(e))}</span>` : '');
  const day = l.bakedAt ? localParts(l.bakedAt, f.zone) : null, today = localParts(ui.run.now, f.zone).date;
  const unknown = ['', s.notKnown] as const;
  return `<fieldset class="line">${ui.run.form.length > 1 ? `<legend>${s.line(f.n(i + 1))}</legend>` : ''}<div class="facts">
    <div><label for="${id}-item">${c.field['itemCode']}</label><select id="${id}-item" data-f="${id}.itemCode">${options([unknown, ...ITEM_CODES.map((k) => [k, c.item[k]] as const)], l.itemCode ?? '')}</select>${heard(x?.itemCode.evidence)}</div>
    <div class="pair"><label for="${id}-qty">${c.field['quantity']}</label><span>${numberBox(`${id}-qty`, l.quantity, f, `data-f="${id}.quantity"`)}<select id="${id}-unit" data-f="${id}.unit" aria-label="${c.field['unit']}">${options([unknown, ...UNITS.map((k) => [k, c.unit[k]] as const)], l.unit ?? '')}</select></span>${heard(x?.quantity.evidence)}</div>
    <div class="pair"><label for="${id}-day">${s.bakedDay}</label><span><select id="${id}-day" data-f="${id}.day">${options([unknown, ['0', s.today], ['1', s.yesterday]], !day ? '' : day.date === today ? '0' : '1')}</select><select id="${id}-time" data-f="${id}.time" aria-label="${s.bakedTime}">${options([unknown, ...halfHours(day ? `${pad(day.hour)}:${pad(day.minute)}` : null).map((t) => [t, clockText(t, f)] as const)], day ? `${pad(day.hour)}:${pad(day.minute)}` : '')}</select></span>${heard(x?.bakeHour.evidence)}</div>
    <div><label for="${id}-fill">${c.field['fillings']}</label><select id="${id}-fill" data-f="${id}.fillings">${options([unknown, ['plain', s.plain], ...FILLINGS.map((k) => [k, c.filling[k]] as const)], l.fillings === null ? '' : l.fillings[0] ?? 'plain')}</select>${heard(x?.fillings.evidence)}</div>
    ${ui.run.offer!.draftLines[i]?.printedDate?.kind === 'unreadable' ? labelForm(ui, f, l, id) : `<div><span class="lab">${s.label}</span><strong>${esc(f.printed(l))}</strong></div>`}</div>
    <details class="allergens" ${l.allergens === null ? 'open' : ''}><summary>${c.field['allergens']}${icon('chevron')}</summary><div>${codes.map((a) => `<label><input type="checkbox" id="${id}-a-${a}" data-f="${id}.allergen" value="${a}" ${l.allergens?.includes(a) ? 'checked' : ''}><span>${c.allergen[a]}</span></label>`).join('')}<label><input type="checkbox" id="${id}-a-none" data-f="${id}.exhausted" ${l.allergenCheckExhausted ? 'checked' : ''}><span>${s.dontKnow}</span></label></div></details>
    <div class="asks">${ASK.map((k) => yesNo(`${id}.${k}`, s.ask[k], l[k], f)).join('')}${yesNo(`${id}.spoilage`, s.ask.spoilage, l.spoilage === null ? null : l.spoilage.length > 0, f)}</div></fieldset>`;
}
/** Nobody could read the photo, so a person reads the packaging. Until then the date stays unreadable and the rules hold the offer. */
function labelForm(ui: Ui, f: Fmt, l: LineFacts, id: string): string {
  const { s } = f, d = l.printedDate?.date ?? null, today = localParts(ui.run.now, f.zone).date, days = Object.entries(s.labelDays).sort((a, b) => Number(a[0]) - Number(b[0]));
  return `<div class="pair"><label for="${id}-lkind">${s.labelKind}</label><span><select id="${id}-lkind" data-f="${id}.lkind">${options([['', s.unreadable], ...(['use_by', 'best_before', 'unspecified'] as const).map((k) => [k, s.rules.dates[k]] as const)], d ? l.printedDate!.kind : '')}</select><select id="${id}-lday" data-f="${id}.lday" aria-label="${s.labelDay}">${options([['', s.notKnown], ...days], d ? days.find(([n]) => addDays(today, Number(n)) === d)?.[0] ?? '' : '')}</select></span></div>`;
}
const halfHours = (also: string | null) => [...new Set([...Array.from({ length: 48 }, (_, i) => `${pad(Math.floor(i / 2))}:${i % 2 ? '30' : '00'}`), ...(also ? [also] : [])])].sort();
const clockText = (t: string, f: Fmt) => new Intl.DateTimeFormat(f.locale, { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }).format(new Date(`2026-01-01T${t}:00Z`));
const pad = (n: number) => String(n).padStart(2, '0');
/** Writes one form control into the draft facts. */
export function edit(ui: Ui, key: string, el: HTMLInputElement | HTMLSelectElement): void {
  const dot = key.indexOf('.'), l = ui.run.form.find((x) => x.lineId === key.slice(0, dot)), k = key.slice(dot + 1), v = el.value;
  if (!l) return;
  const q = (id: string) => (document.getElementById(`${l.lineId}-${id}`) as HTMLInputElement).value;
  if (k === 'quantity') l.quantity = /^\d+$/.test(western(v)) ? Number(western(v)) : null;
  else if (k === 'itemCode' || k === 'unit') Object.assign(l, { [k]: v || null });
  else if (k === 'fillings') { l.fillings = v === '' ? null : v === 'plain' ? [] : [v as (typeof FILLINGS)[number]]; }
  else if (k === 'day' || k === 'time') {
    const [day, time] = [q('day'), q('time')], z = ui.run.place.timeZone;
    if (!day || !time) l.bakedAt = null;
    else { const d = new Date(`${localParts(ui.run.now, z).date}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - Number(day)); const [h, m] = time.split(':').map(Number); l.bakedAt = zonedToUtc(d.toISOString().slice(0, 10), h!, m!, z); }
  } else if (k === 'lkind' || k === 'lday') {
    const [kind, day] = [q('lkind'), q('lday')];
    l.printedDate = kind && day ? { kind: kind as DateKind, date: addDays(localParts(ui.run.now, ui.run.place.timeZone).date, Number(day)) } : { kind: 'unreadable', date: null };
  } else if (k === 'allergen') { const has = new Set(l.allergens ?? []); if ((el as HTMLInputElement).checked) has.add(v as never); else has.delete(v as never); l.allergens = has.size > 0 ? [...has] : null; l.allergenCheckExhausted = false; }
  else if (k === 'exhausted') { l.allergenCheckExhausted = (el as HTMLInputElement).checked; if (l.allergenCheckExhausted) l.allergens = null; }
  else if (k === 'spoilage') l.spoilage = v === 'true' ? ['damage'] : [];
  else if ((ASK as readonly string[]).includes(k)) Object.assign(l, { [k]: v === 'true' });
}

export function ruleRows(results: readonly RuleResult[], f: Fmt, nameOf: (id: string | null) => string): string {
  const bad = results.filter((r) => r.outcome !== 'PASS').sort((a, b) => (a.outcome === b.outcome ? 0 : a.outcome === 'BLOCK' ? -1 : 1));
  const failed = new Set(bad.map((r) => r.ruleId)), good = RULE_ORDER.filter((r) => !failed.has(r) && results.some((x) => x.ruleId === r));
  return `${bad.length > 0 ? `<ul class="findings">${bad.map((r) => `<li class="${r.outcome.toLowerCase()}">${icon(DECISION_ICON[r.outcome as 'HOLD' | 'BLOCK'])}<div><strong>${esc(describeResult(r, f.lang))}</strong><span class="note">${esc(r.ruleId)} ${esc(f.c.rule[r.ruleId])}${nameOf(r.lineId)}</span></div></li>`).join('')}</ul>` : ''}
    <details class="passed" ${bad.length === 0 ? 'open' : ''}><summary>${f.s.passed(f.n(good.length))}${icon('chevron')}</summary><ul>${good.map((r) => `<li>${icon('check')}${r} ${esc(f.c.rule[r])}</li>`).join('')}</ul></details>`;
}
function check(ui: Ui, f: Fmt): string {
  const { s } = f, o = ui.run.offer!, r = o.ruleReport!, open = o.warnings.filter((w) => w.resolvedBy === null);
  const nameOf = (id: string | null) => (id && o.lines.length > 1 ? `${f.sep}${f.item(o.lines.find((l) => l.lineId === id)!)}` : '');
  const quality = r.results.some((x) => x.reason === 'date_quality_check');
  const acts = o.status === 'IN_REVIEW' ? [button('send', s.toDispatcher, 'main', 'headset'), button('edit', s.changeFacts)] : o.status === 'BLOCKED' ? [button('again', s.again, 'main', 'restart'), button('view', s.rules.attacksTitle, 'quiet', undefined, 'rules')] : [button('edit', s.changeFacts, 'main', 'clipboard')];
  return `<div class="ruling ${r.decision.toLowerCase()}">${icon(DECISION_ICON[r.decision])}${title(s.decided[r.decision])}</div><p>${s.explain[r.decision]}</p>
    ${o.lines.length > 1 ? `<ul class="split">${r.lines.map((l) => `<li>${verdict(l.decision, f)} ${esc(f.item(o.lines.find((x) => x.lineId === l.lineId)!))}${f.sep}${s.lineOut[l.decision]}</li>`).join('')}</ul>` : ''}
    ${ruleRows(r.results, f, nameOf)}
    ${o.status === 'ON_HOLD' ? `<div class="settle"><h3>${s.whatNext}</h3>${open.map((w) => resolver(w, f)).join('')}${quality ? `<div><p>${s.quality}</p>${button('quality', s.qualityOk, 'quiet', undefined, 'yes')}${button('quality', s.qualityBad, 'quiet', undefined, 'no')}</div>` : ''}${actions(...acts)}</div>` : actions(...acts)}
    <p class="note">${esc(s.pack(r.packId, r.packVersion))}</p>`;
}
function resolver(w: Warning, f: Fmt): string {
  const { s } = f;
  if (w.code === 'possible_mould' || w.code === 'possible_spoilage') return `<div><p>${s.mouldAsk}</p>${button('resolve', s.mouldNo, 'quiet', undefined, `${w.id}:not_present`)}${button('resolve', s.mouldYes, 'quiet', undefined, `${w.id}:confirmed`)}</div>`;
  if (w.code === 'safety_fact_changed') return `<div><p>${s.changedAsk}</p>${button('resolve', s.changedOk, 'quiet', undefined, `${w.id}:corrected`)}</div>`;
  if (w.code === 'unsupported_evidence' || w.code === 'low_confidence') return `<div><p>${esc(cap(describeWarning(w, f.lang)))}</p>${button('resolve', s.genericResolve, 'quiet', undefined, `${w.id}:corrected`)}</div>`;
  return '';
}
const travelling = (ui: Ui, f: Fmt) => { const o = ui.run.offer!, ids = o.charity ? Object.keys(o.charity.quantities) : allowedLineIds(o); return o.lines.filter((l) => ids.includes(l.lineId)).map((l) => ({ l, max: o.charity?.quantities[l.lineId] ?? l.quantity!, text: `${f.item(l)}${f.sep}${f.amount({ ...l, quantity: o.charity?.quantities[l.lineId] ?? l.quantity })}` })); };
const goods = (ui: Ui, f: Fmt, head: string) => `<dl class="plan"><div><dt>${head}</dt><dd>${travelling(ui, f).map((x) => esc(x.text)).join('<br>')}</dd></div>`;

function review(ui: Ui, f: Fmt): string {
  const { s } = f, orders = ui.run.extraction?.suspectedInstructions ?? [];
  return `${title(s.approve)}${goods(ui, f, s.travels)}<div><dt>${s.clock}</dt><dd>${f.time(ui.run.now)}</dd></div><div><dt>${s.dropoff}</dt><dd>${f.at(ui.run.plan.dropoffAt, ui.run.now)}</dd></div><div><dt>${s.closes}</dt><dd>${f.at(ui.run.context().plan.receiverClosesAt!, ui.run.now)}</dd></div></dl>
    ${orders.length > 0 ? `<div class="orders"><p>${icon('warn')}<strong>${s.flagged}</strong></p><q dir="auto">${esc(orders.join(' '))}</q><p class="note">${s.flaggedNote}</p></div>` : ''}
    <p>${s.approveHint}${ui.run.needsColleague ? ` ${s.colleague}` : ''}</p>${actions(button('approve', s.approve, 'main', 'check'), button('wait', s.wait, 'quiet', 'clock'))}<p class="note">${s.waitHint}</p>`;
}
function charity(ui: Ui, f: Fmt): string {
  const { s } = f, xs = travelling(ui, f);
  return `${title(s.accepting)}${goods(ui, f, s.travels)}<div><dt>${s.dropoff}</dt><dd>${f.time(ui.run.plan.dropoffAt)}</dd></div></dl>
    <div class="counts">${xs.map((x) => `<div><label for="take-${x.l.lineId}">${esc(f.item(x.l))}</label>${numberBox(`take-${x.l.lineId}`, x.max, f)}</div>`).join('')}</div>
    ${actions(button('accept', s.accept, 'main', 'check'), button('accept-part', s.acceptPart), button('decline', s.decline))}`;
}
function volunteer(ui: Ui, f: Fmt): string {
  const { s } = f, p = ui.run.plan, pl = ui.run.place;
  return `${title(s.claim)}<div class="route"><span>${icon('store')}<strong>${esc(pl.donor[f.lang])}</strong>${s.pickup} ${f.time(p.pickupAt)}</span><span class="way">${formatDistance(p.meters, pl.key, f.locale)}</span><span>${icon('hand')}<strong>${esc(pl.receiver[f.lang])}</strong>${s.dropoff} ${f.time(p.dropoffAt)}</span></div>
    ${goods(ui, f, s.travels)}<div><dt>${s.closes}</dt><dd>${f.time(ui.run.context().plan.receiverClosesAt!)}</dd></div></dl>${actions(button('claim', s.claim, 'main', 'bike'))}`;
}
function handover(ui: Ui, f: Fmt): string {
  const { s } = f, h = ui.run.offer!.handover!;
  const phone = `<div class="phone"><p>${icon('phone')}${s.codeOnPhone}</p><output dir="ltr">${esc(f.digits(ui.run.code ?? ''))}</output><p class="note">${s.codeHint}</p></div>`;
  if (h.locked) return `${title(s.handover)}<p>${s.locked}</p>${actions(button('reissue', s.reissue, 'main', 'headset'))}`;
  return `${title(s.handover)}<div class="door">${phone}<div>
      <label class="field" for="code">${s.code}</label><input id="code" class="code" inputmode="numeric" autocomplete="off" maxlength="4" dir="ltr" ${h.attempts > 0 ? 'aria-describedby="left" aria-invalid="true"' : ''}>
      ${h.attempts > 0 ? `<p id="left" class="bad">${s.wrong(f.n(MAX_CODE_ATTEMPTS - h.attempts))}</p>` : ''}
      <div class="counts">${travelling(ui, f).map((x) => `<div><label for="got-${x.l.lineId}">${esc(s.count(f.item(x.l)))}</label>${numberBox(`got-${esc(x.l.lineId)}`, ui.run.door.counts[x.l.lineId] ?? x.max, f)}</div>`).join('')}</div></div></div>
    <div class="asks">${yesNo('door.torn', s.torn, ui.run.door.torn, f)}${yesNo('door.spoil', s.doorSpoil, ui.run.door.spoil, f)}</div>${actions(button('handover', s.handover, 'main', 'check'))}`;
}
function receipt(ui: Ui, f: Fmt): string {
  const { s } = f, h = ui.run.offer!.handover!;
  const got = travelling(ui, f).map((x) => `${f.item(x.l)}${f.sep}${f.amount({ ...x.l, quantity: h.counts![x.l.lineId]! })}`);
  return `${title(s.receiptAsk)}<dl class="plan"><div><dt>${s.carried}</dt><dd>${got.map(esc).join('<br>')}</dd></div><div><dt>${s.dropoff}</dt><dd>${f.time(ui.run.arrival)}</dd></div></dl>${actions(button('receive', s.received, 'main', 'check', 'received'), button('receive', s.refused, 'quiet', undefined, 'rejected'))}`;
}
function ended(ui: Ui, f: Fmt): string { return `${title(f.s.done[ui.run.offer!.status] ?? '')}<p>${f.s.doneHint}</p>${actions(button('again', f.s.again, 'main', 'restart'))}`; }
