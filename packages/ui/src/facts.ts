import { addDays, describeResult, describeWarning, FILLINGS, ITEM_CODES, localParts, packForCountry, UNITS, zonedToUtc, type DateKind, type LineFacts, type RuleResult, type Warning } from '@frd/domain';
import { questionsFor, type QuestionKey } from './kinds.ts';
import { RULE_ORDER } from './strings.ts';
import { button, DECISION_ICON, esc, Fmt, icon, numberBox, options, western, yesNo, type Page } from './view.ts';

/** The form in which a person states the facts, and the rows that explain a result. */
const ASK = ['packaged', 'needsChilling', 'packagingDamaged', 'leftUnattended', 'servedBefore', 'homeMade'] as const;
export function readBackText(ui: Page): string {
  const f = new Fmt(ui), { run } = ui;
  const said = run.form.filter((l) => l.itemCode !== null).map((l) => [f.item(l), l.quantity === null && l.unit === null ? '' : f.amount(l), l.bakedAt ? f.low(`${f.s.docket.baked} ${f.low(f.dayTime(l.bakedAt, run.now))}`) : '', l.fillings ? f.low(f.fillings(l)) : ''].filter(Boolean).join(f.sep));
  const need = run.questions.filter((q) => { const l = run.form.find((x) => x.lineId === q.lineId); return l && (q.field === 'labelPhoto' ? l.printedDate?.kind === 'unreadable' : l[q.field] === null); });
  const names = [...new Set(need.map((q) => f.c.field[q.field]!.toLowerCase()))];
  return `${said.map((x) => `<p class="said">${esc(x)}.</p>`).join('')}${names.length > 0 ? `<p class="need">${esc(f.s.stillNeed(f.list(names)))}</p>` : said.length > 0 ? `<p>${f.s.right}</p>` : ''}`;
}
export const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
export function lineForm(ui: Page, f: Fmt, l: LineFacts, i: number): string {
  const { s, c } = f, id = esc(l.lineId), x = ui.run.extraction?.lines[i], codes = packForCountry(ui.run.place.key).allergenScheme.codes;
  const heard = (e: string | null | undefined) => (e ? `<span class="heard" dir="auto">${esc(s.heard(e))}</span>` : '');
  const day = l.bakedAt ? localParts(l.bakedAt, f.zone) : null, today = localParts(ui.run.now, f.zone).date;
  const unknown = ['', s.notKnown] as const, asked = questionsFor(l.itemCode), when = (k: QuestionKey, html: string) => (asked.includes(k) ? html : '');
  return `<fieldset class="line">${ui.run.form.length > 1 ? `<legend>${s.line(f.n(i + 1))}</legend>` : ''}<div class="facts">
    <div><label for="${id}-item">${c.field['itemCode']}</label><select id="${id}-item" data-f="${id}.itemCode">${options([unknown, ...ITEM_CODES.map((k) => [k, c.item[k]] as const)], l.itemCode ?? '')}</select>${heard(x?.itemCode.evidence)}</div>
    <div class="pair"><label for="${id}-qty">${c.field['quantity']}</label><span>${numberBox(`${id}-qty`, l.quantity, f, `data-f="${id}.quantity"`)}<select id="${id}-unit" data-f="${id}.unit" aria-label="${c.field['unit']}">${options([unknown, ...UNITS.map((k) => [k, c.unit[k]] as const)], l.unit ?? '')}</select></span>${heard(x?.quantity.evidence)}</div>
    ${when('made', `<div class="pair"><label for="${id}-day">${s.bakedDay}</label><span><select id="${id}-day" data-f="${id}.day">${options([unknown, ['0', s.today], ['1', s.yesterday]], !day ? '' : day.date === today ? '0' : '1')}</select><select id="${id}-time" data-f="${id}.time" aria-label="${s.bakedTime}">${options([unknown, ...halfHours(day ? `${pad(day.hour)}:${pad(day.minute)}` : null).map((t) => [t, clockText(t, f)] as const)], day ? `${pad(day.hour)}:${pad(day.minute)}` : '')}</select></span>${heard(x?.bakeHour.evidence)}</div>`)}
    ${when('filling', `<div><label for="${id}-fill">${c.field['fillings']}</label><select id="${id}-fill" data-f="${id}.fillings">${options([unknown, ['plain', s.plain], ...FILLINGS.map((k) => [k, c.filling[k]] as const)], l.fillings === null ? '' : l.fillings[0] ?? 'plain')}</select>${heard(x?.fillings.evidence)}</div>`)}
    ${ui.run.offer!.draftLines[i]?.printedDate?.kind === 'unreadable' ? labelForm(ui, f, l, id) : `<div><span class="lab">${s.label}</span><strong>${esc(f.printed(l))}</strong></div>`}</div>
    <details class="allergens" ${l.allergens === null ? 'open' : ''}><summary>${c.field['allergens']}${icon('chevron')}</summary><div>${codes.map((a) => `<label><input type="checkbox" id="${id}-a-${a}" data-f="${id}.allergen" value="${a}" ${l.allergens?.includes(a) ? 'checked' : ''}><span>${c.allergen[a]}</span></label>`).join('')}<label><input type="checkbox" id="${id}-a-none" data-f="${id}.exhausted" ${l.allergenCheckExhausted ? 'checked' : ''}><span>${s.dontKnow}</span></label></div></details>
    <div class="asks">${ASK.filter((k) => asked.includes(k)).map((k) => yesNo(`${id}.${k}`, s.ask[k], l[k], f)).join('')}${yesNo(`${id}.spoilage`, s.ask.spoilage, l.spoilage === null ? null : l.spoilage.length > 0, f)}</div></fieldset>`;
}
/** Nobody could read the photo, so a person reads the packaging. Until then the date stays unreadable and the rules hold the offer. */
function labelForm(ui: Page, f: Fmt, l: LineFacts, id: string): string {
  const { s } = f, d = l.printedDate?.date ?? null, today = localParts(ui.run.now, f.zone).date, days = Object.entries(s.labelDays).sort((a, b) => Number(a[0]) - Number(b[0]));
  return `<div class="pair"><label for="${id}-lkind">${s.labelKind}</label><span><select id="${id}-lkind" data-f="${id}.lkind">${options([['', s.unreadable], ...(['use_by', 'best_before', 'unspecified'] as const).map((k) => [k, s.rules.dates[k]] as const)], d ? l.printedDate!.kind : '')}</select><select id="${id}-lday" data-f="${id}.lday" aria-label="${s.labelDay}">${options([['', s.notKnown], ...days], d ? days.find(([n]) => addDays(today, Number(n)) === d)?.[0] ?? '' : '')}</select></span></div>`;
}
const halfHours = (also: string | null) => [...new Set([...Array.from({ length: 48 }, (_, i) => `${pad(Math.floor(i / 2))}:${i % 2 ? '30' : '00'}`), ...(also ? [also] : [])])].sort();
const clockText = (t: string, f: Fmt) => new Intl.DateTimeFormat(f.locale, { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }).format(new Date(`2026-01-01T${t}:00Z`));
const pad = (n: number) => String(n).padStart(2, '0');
/** Writes one form control into the draft facts. */
export function edit(ui: Page, key: string, el: HTMLInputElement | HTMLSelectElement): void {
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

export function ruleRows(results: readonly RuleResult[], f: Fmt, nameOf: (id: string | null) => string, open = true): string {
  const bad = results.filter((r) => r.outcome !== 'PASS').sort((a, b) => (a.outcome === b.outcome ? 0 : a.outcome === 'BLOCK' ? -1 : 1));
  const failed = new Set(bad.map((r) => r.ruleId)), good = RULE_ORDER.filter((r) => !failed.has(r) && results.some((x) => x.ruleId === r));
  return `${bad.length > 0 ? `<ul class="findings">${bad.map((r) => `<li class="${r.outcome.toLowerCase()}">${icon(DECISION_ICON[r.outcome as 'HOLD' | 'BLOCK'])}<div><strong>${esc(describeResult(r, f.lang))}</strong><span class="note">${esc(f.s.ruleName(r.ruleId, f.c.rule[r.ruleId])).replace(esc(r.ruleId), `<bdi dir="ltr" class="rule-id">${esc(r.ruleId)}</bdi>`)}${nameOf(r.lineId)}</span></div></li>`).join('')}</ul>` : ''}
    <details class="passed" ${open && bad.length === 0 ? 'open' : ''}><summary>${f.s.passed(f.n(good.length))}${icon('chevron')}</summary><ul>${good.map((r) => `<li>${icon('check')}<bdi dir="ltr" class="rule-id">${r}</bdi> ${esc(f.c.rule[r])}</li>`).join('')}</ul></details>`;
}
/** The question that settles a warning, for a dispatcher. */
export function resolver(w: Warning, f: Fmt): string {
  const { s } = f;
  if (w.code === 'possible_mould' || w.code === 'possible_spoilage') return `<div><p>${s.mouldAsk}</p>${button('resolve', s.mouldNo, 'quiet', undefined, `${w.id}:not_present`)}${button('resolve', s.mouldYes, 'quiet', undefined, `${w.id}:confirmed`)}</div>`;
  if (w.code === 'safety_fact_changed') return `<div><p>${s.changedAsk}</p>${button('resolve', s.changedOk, 'quiet', undefined, `${w.id}:corrected`)}</div>`;
  if (w.code === 'unsupported_evidence' || w.code === 'low_confidence') return `<div><p>${esc(cap(describeWarning(w, f.lang)))}</p>${button('resolve', s.genericResolve, 'quiet', undefined, `${w.id}:corrected`)}</div>`;
  return '';
}
