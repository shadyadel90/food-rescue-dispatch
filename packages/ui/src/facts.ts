import { describeResult, describeWarning, FILLINGS, foodType, ITEM_CODES, localParts, needsDate, needsTemperature, packForCountry, requiredFacts, toCelsius, UNITS, zonedToUtc, type DateKind, type LineFacts, type RuleResult, type Warning } from '@frd/domain';
import { RULE_ORDER } from './strings.ts';
import { button, esc, Fmt, icon, numberBox, options, western, yesNo, type Page } from './view.ts';

/** The five things that are nearly always false. They are asked together, and one answer states them all. */
const TROUBLE = ['packagingDamaged', 'leftUnattended', 'servedBefore', 'homeMade', 'needsChilling', 'spoilage'] as const;
const YES_NO = ['packaged', 'needsChilling', 'packagingDamaged', 'leftUnattended', 'servedBefore', 'homeMade', 'pasteurised'] as const;
type Ask = 'itemCode' | 'amount' | 'made' | 'storage' | 'temperatureC' | 'pasteurised' | 'printedDate' | 'fillings' | 'allergens' | 'packaged' | 'trouble';
const ORDER: readonly Ask[] = ['itemCode', 'amount', 'made', 'storage', 'temperatureC', 'pasteurised', 'printedDate', 'fillings', 'allergens', 'packaged', 'trouble'];
const empty = (x: unknown) => x === null || x === undefined;
const troubles = (l: LineFacts) => { const need = requiredFacts(l) as readonly string[]; return TROUBLE.filter((k) => need.includes(k)); };

/** What is still open for one item. Which questions there are depends on the food, by the same list the rules use. */
function open(l: LineFacts): Ask[] {
  const need = requiredFacts(l) as readonly string[];
  return ORDER.filter((k) => {
    switch (k) {
      case 'amount': return empty(l.quantity) || empty(l.unit);
      case 'made': return need.includes('bakedAt') && empty(l.bakedAt);
      case 'printedDate': return l.printedDate?.kind === 'unreadable' || (l.printedDate === null && needsDate(foodType(l.itemCode)));
      case 'allergens': return l.allergens === null && !l.allergenCheckExhausted;
      case 'trouble': return troubles(l).some((t) => empty(l[t]));
      default: return need.includes(k) && empty(l[k]);
    }
  });
}
const next = (ui: Page): { l: LineFacts; ask: Ask } | null => { for (const l of ui.run.form) { const ask = open(l).find((k) => !ui.run.skipped.includes(`${l.lineId}|${k}`)); if (ask) return { l, ask }; } return null; };
const label = (f: Fmt, l: LineFacts) => (f.made(l) === 'cooked' ? f.c.field['cookedAt']! : f.c.field['bakedAt']!);

/** The facts as they stand, one row each. A tick means it is known, and what nobody knows says so. */
export function readBackText(ui: Page): string {
  const f = new Fmt(ui), { s, c } = f, yes = (b: boolean) => (b ? s.yes : s.no);
  return ui.run.form.map((l, i) => {
    const need = requiredFacts(l) as readonly string[], row = (name: string, value: string | null) => `<div><dt>${name}</dt><dd class="${value === null ? 'blank' : ''}">${esc(value ?? s.notKnown)}</dd>${value === null ? '' : icon('check')}</div>`;
    const maybe = (k: string, name: string, value: string | null) => (value !== null || ui.run.skipped.includes(`${l.lineId}|${k}`) ? row(name, value) : '');
    const bad = troubles(l).filter((k) => (k === 'spoilage' ? (l.spoilage ?? []).length > 0 : l[k] === true));
    return `${ui.run.form.length > 1 ? `<h3>${s.line(f.n(i + 1))}</h3>` : ''}<dl class="known">${row(c.field['itemCode']!, l.itemCode === null ? null : l.quantity === null && l.unit === null ? f.item(l) : f.title(l))}
      ${need.includes('bakedAt') ? maybe('made', label(f, l), l.bakedAt ? f.dayTime(l.bakedAt, ui.run.now) : null) : ''}${needsTemperature(foodType(l.itemCode)) ? maybe('storage', s.docket.kept, l.storage ? f.kept(l) : null) : ''}
      ${need.includes('pasteurised') ? maybe('pasteurised', s.ask.pasteurised, empty(l.pasteurised) ? null : yes(l.pasteurised!)) : ''}${need.includes('fillings') ? maybe('fillings', c.field['fillings']!, l.fillings ? f.fillings(l) : null) : ''}
      ${l.printedDate?.date ? row(s.label, f.printed(l)) : maybe('printedDate', s.label, null)}${maybe('allergens', c.field['allergens']!, l.allergens ? f.allergens(l) : null)}${need.includes('packaged') ? maybe('packaged', needsDate(foodType(l.itemCode)) ? s.ask.sealed : s.ask.packaged, empty(l.packaged) ? null : yes(l.packaged!)) : ''}
      ${bad.map((k) => row(s.ask[k], s.yes)).join('')}</dl>`;
  }).join('');
}
/** One question at a time. When none is left, `after` is shown, which is where a person confirms. */
export function asking(ui: Page, after: string): string {
  const q = next(ui);
  if (!q) return after;
  const f = new Fmt(ui), { s } = f, { l, ask } = q, z = s.quiz, id = `q-${esc(l.lineId)}`, codes = packForCountry(ui.run.place.key).allergenScheme.codes;
  const pick = (value: string, text: string, kind: 'main' | 'quiet' | 'plain' = 'plain') => `<button type="button" class="${kind}" data-act="answer" data-arg="${esc(l.lineId)}|${ask}|${value}">${esc(text)}</button>`;
  const unsure = pick('unsure', z.unsure, 'quiet'), done = `${pick('done', z.next, 'main')}${unsure}`, set = (inner: string, answers: string) => `<div class="fields" data-set>${inner}</div><div class="choices">${answers}</div>`, unknown = ['', s.notKnown] as const;
  const body = (): [string, string] => {
    switch (ask) {
      case 'itemCode': return [z.item, set(`<select id="${id}-item" data-f="${l.lineId}.itemCode" aria-labelledby="ask-h">${options([unknown, ...ITEM_CODES.map((k) => [k, f.c.item[k]] as const)], l.itemCode ?? '')}</select>`, done)];
      case 'amount': return [z.amount, set(amountFields(f, l, id), done)];
      case 'made': return [f.made(l) === 'cooked' ? z.cooked : z.baked, set(madeFields(ui, f, l, id), done)];
      case 'storage': return [z.storage, `<div class="choices">${(['fridge', 'hot', 'room'] as const).map((k) => pick(k, z.storages[k])).join('')}${unsure}</div>`];
      case 'temperatureC': return [z.temperature[l.storage!], set(degreeField(f, l, id), done)];
      case 'printedDate': return [z.date, set(labelFields(f, l, id), done)];
      case 'fillings': return [z.filling, `<div class="choices">${pick('plain', s.plain, 'main')}${FILLINGS.map((k) => pick(k, f.c.filling[k])).join('')}${unsure}</div>`];
      case 'allergens': return [z.allergens, `<div class="chips">${chips(f, l, id, codes)}</div><div class="choices">${pick('done', z.that, 'main')}${pick('nothing', z.nothing)}${unsure}</div>`];
      case 'trouble': return [z.trouble, `<ul class="troubles">${troubles(l).map((k) => `<li>${s.ask[k]}</li>`).join('')}</ul><div class="choices">${pick('none', z.none, 'main')}${pick('some', z.some)}${unsure}</div>`];
      default: return [ask === 'packaged' && needsDate(foodType(l.itemCode)) ? s.ask.sealed : s.ask[ask], `<div class="choices">${pick('true', s.yes, 'main')}${pick('false', s.no)}${unsure}</div>`];
    }
  };
  const [title, html] = body();
  return `<section class="quiz bar" aria-labelledby="ask-h"><h2 id="ask-h">${esc(title)}${ui.run.form.length > 1 ? ` <span class="note">${esc(f.item(l))}</span>` : ''}</h2>${html}</section>`;
}
/** Takes one answer. "Not sure" leaves the fact empty, and an empty fact holds the offer. */
export function answer(ui: Page, arg: string): void {
  const [lineId, ask, value] = arg.split('|') as [string, Ask, string], l = ui.run.form.find((x) => x.lineId === lineId);
  if (!l) return;
  const skip = () => { if (!ui.run.skipped.includes(`${lineId}|${ask}`)) ui.run.skipped.push(`${lineId}|${ask}`); };
  if (value === 'unsure' || value === 'some') return skip();
  if (ask === 'trouble') { for (const k of troubles(l)) if (empty(l[k])) Object.assign(l, { [k]: k === 'spoilage' ? [] : false }); }
  else if (ask === 'fillings') l.fillings = value === 'plain' ? [] : [value as (typeof FILLINGS)[number]];
  else if (ask === 'storage') { l.storage = value as 'room'; if (value === 'room') l.temperatureC = null; }
  else if (ask === 'packaged' || ask === 'pasteurised') l[ask] = value === 'true';
  else if (ask === 'allergens') { if (value === 'nothing') l.allergens = []; } // a food without allergens has to be said, and an untouched list is not saying it
  if (open(l).includes(ask)) skip(); // "Next" with nothing filled in is the same as not knowing
}
const amountFields = (f: Fmt, l: LineFacts, id: string) => `<label for="${id}-qty" class="sr">${f.c.field['quantity']}</label>${numberBox(`${id}-qty`, l.quantity, f, `data-f="${l.lineId}.quantity"`)}<select id="${id}-unit" data-f="${l.lineId}.unit" aria-label="${f.c.field['unit']}">${options([['', f.s.notKnown], ...UNITS.map((k) => [k, f.c.unit[k]] as const)], l.unit ?? '')}</select>`;
function madeFields(ui: Page, f: Fmt, l: LineFacts, id: string): string {
  const { s } = f, day = l.bakedAt ? localParts(l.bakedAt, f.zone) : null, today = localParts(ui.run.now, f.zone).date, at = day ? `${pad(day.hour)}:${pad(day.minute)}` : null, unknown = ['', s.notKnown] as const;
  return `<select id="${id}-day" data-f="${l.lineId}.day" aria-label="${label(f, l)}">${options([unknown, ['0', s.today], ['1', s.yesterday], ...(day && day.date !== today && dayBefore(today) !== day.date ? [[String(Math.round((Date.parse(today) - Date.parse(day.date)) / 86_400_000)), f.dayTime(l.bakedAt!, ui.run.now)] as const] : [])], !day ? '' : String(Math.round((Date.parse(today) - Date.parse(day.date)) / 86_400_000)))}</select><select id="${id}-time" data-f="${l.lineId}.time" aria-label="${s.bakedTime}">${options([unknown, ...halfHours(at).map((t) => [t, clockText(t, f)] as const)], at ?? '')}</select>`;
}
const dayBefore = (d: string) => new Date(Date.parse(d) - 86_400_000).toISOString().slice(0, 10);
const degreeField = (f: Fmt, l: LineFacts, id: string) => `<input id="${id}-deg" class="num" type="text" inputmode="decimal" maxlength="5" autocomplete="off" data-f="${l.lineId}.temperatureC" aria-label="${f.c.field['temperatureC']}" value="${typeof l.temperatureC === 'number' ? f.digits(String(f.scale === 'F' ? Math.round(l.temperatureC * 1.8 + 32) : l.temperatureC)) : ''}"><span aria-hidden="true" dir="ltr">°${f.scale}</span>`;
const labelFields = (f: Fmt, l: LineFacts, id: string) => `<select id="${id}-lkind" data-f="${l.lineId}.lkind" aria-label="${f.s.labelKind}">${options([['', l.printedDate?.kind === 'unreadable' ? f.s.unreadable : f.s.notKnown], ...(['use_by', 'best_before', 'unspecified'] as const).map((k) => [k, f.s.rules.dates[k]] as const)], l.printedDate?.date ? l.printedDate.kind : '')}</select><input id="${id}-lday" type="date" data-f="${l.lineId}.lday" aria-label="${f.s.labelDay}" value="${esc(l.printedDate?.date ?? '')}">`;
const chips = (f: Fmt, l: LineFacts, id: string, codes: readonly (keyof Fmt['c']['allergen'])[]) => codes.map((a) => `<label><input type="checkbox" id="${id}-a-${a}" data-f="${l.lineId}.allergen" value="${a}" ${l.allergens?.includes(a) ? 'checked' : ''}><span>${f.c.allergen[a]}</span></label>`).join('');

export const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
/** Every fact at once, folded away, for the person who has to put one right. */
export function correct(ui: Page): string { const f = new Fmt(ui); return `<details class="correct" data-fold="correct"><summary>${f.s.quiz.correct}${icon('chevron')}</summary>${ui.run.form.map((l, i) => lineForm(ui, f, l, i)).join('')}</details>`; }
function lineForm(ui: Page, f: Fmt, l: LineFacts, i: number): string {
  const { s, c } = f, id = esc(l.lineId), x = ui.run.extraction?.lines[i], codes = packForCountry(ui.run.place.key).allergenScheme.codes, need = requiredFacts(l) as readonly string[], type = foodType(l.itemCode);
  const heard = (e: string | null | undefined) => (e ? `<span class="heard" dir="auto">${esc(s.heard(e))}</span>` : ''), unknown = ['', s.notKnown] as const;
  const field = (name: string, inner: string, e?: string | null) => `<div class="pair" role="group" aria-label="${esc(name)}"><span class="lab">${name}</span><span data-set>${inner}</span>${heard(e)}</div>`;
  const read = ui.run.offer!.draftLines.find((d) => d.lineId === l.lineId)?.printedDate?.date;
  return `<fieldset class="line">${ui.run.form.length > 1 ? `<legend>${s.line(f.n(i + 1))}</legend>` : ''}<div class="facts">
    <div><label for="${id}-item">${c.field['itemCode']}</label><select id="${id}-item" data-f="${id}.itemCode">${options([unknown, ...ITEM_CODES.map((k) => [k, c.item[k]] as const)], l.itemCode ?? '')}</select>${heard(x?.itemCode.evidence)}</div>
    ${field(c.field['quantity']!, amountFields(f, l, id), x?.quantity.evidence)}
    ${need.includes('bakedAt') ? field(label(f, l), madeFields(ui, f, l, id), x?.bakeHour.evidence) : ''}
    ${need.includes('storage') ? `<div><label for="${id}-storage">${c.field['storage']}</label><select id="${id}-storage" data-f="${id}.storage">${options([unknown, ...(['fridge', 'hot', 'room'] as const).map((k) => [k, s.quiz.storages[k]] as const)], l.storage ?? '')}</select>${heard(x?.storage.evidence)}</div>${field(c.field['temperatureC']!, degreeField(f, l, id), x?.temperatureC.evidence)}` : ''}
    ${need.includes('fillings') ? `<div><label for="${id}-fill">${c.field['fillings']}</label><select id="${id}-fill" data-f="${id}.fillings">${options([unknown, ['plain', s.plain], ...FILLINGS.map((k) => [k, c.filling[k]] as const)], l.fillings === null ? '' : l.fillings[0] ?? 'plain')}</select>${heard(x?.fillings.evidence)}</div>` : ''}
    ${!read && (l.printedDate !== null || needsDate(type)) ? field(s.label, labelFields(f, l, id)) : `<div><span class="lab">${s.label}</span><strong>${esc(f.printed(l))}</strong></div>`}</div>
    <fieldset class="allergens"><legend>${c.field['allergens']}</legend><div class="chips">${chips(f, l, id, codes)}<label><input type="checkbox" id="${id}-a-none" data-f="${id}.exhausted" ${l.allergenCheckExhausted ? 'checked' : ''}><span>${s.dontKnow}</span></label></div></fieldset>
    <div class="asks">${YES_NO.filter((k) => need.includes(k)).map((k) => yesNo(`${id}.${k}`, k === 'packaged' && needsDate(type) ? s.ask.sealed : s.ask[k], l[k] ?? null, f)).join('')}${yesNo(`${id}.spoilage`, s.ask.spoilage, l.spoilage === null ? null : l.spoilage.length > 0, f)}</div></fieldset>`;
}
const halfHours = (also: string | null) => [...new Set([...Array.from({ length: 48 }, (_, i) => `${pad(Math.floor(i / 2))}:${i % 2 ? '30' : '00'}`), ...(also ? [also] : [])])].sort();
const clockText = (t: string, f: Fmt) => new Intl.DateTimeFormat(f.locale, { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }).format(new Date(`2026-01-01T${t}:00Z`));
const pad = (n: number) => String(n).padStart(2, '0');
/** Writes one form control into the draft facts. */
export function edit(ui: Page, key: string, el: HTMLInputElement | HTMLSelectElement): void {
  const dot = key.indexOf('.'), l = ui.run.form.find((x) => x.lineId === key.slice(0, dot)), k = key.slice(dot + 1), v = el.value;
  if (!l) return;
  const beside = (name: string) => el.closest('[data-set]')!.querySelector<HTMLInputElement>(`[data-f="${l.lineId}.${name}"]`)!.value;
  if (k === 'quantity') l.quantity = /^\d+$/.test(western(v)) ? Number(western(v)) : null;
  else if (k === 'itemCode' || k === 'unit' || k === 'storage') Object.assign(l, { [k]: v || null });
  else if (k === 'temperatureC') { const t = western(v).replace('٫', '.').replace(',', '.'); l.temperatureC = /^-?\d+(\.\d+)?$/.test(t) && Math.abs(Number(t)) < 300 ? toCelsius(Number(t), packForCountry(ui.run.place.key).temperature.scale) : null; }
  else if (k === 'fillings') { l.fillings = v === '' ? null : v === 'plain' ? [] : [v as (typeof FILLINGS)[number]]; }
  else if (k === 'day' || k === 'time') {
    const day = beside('day'), time = beside('time'), z = ui.run.place.timeZone;
    if (!day || !time) l.bakedAt = null;
    else { const d = new Date(`${localParts(ui.run.now, z).date}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - Number(day)); const [h, m] = time.split(':').map(Number); l.bakedAt = zonedToUtc(d.toISOString().slice(0, 10), h!, m!, z); }
  } else if (k === 'lkind' || k === 'lday') {
    const kind = beside('lkind'), day = beside('lday'), draft = ui.run.offer?.draftLines.find((d) => d.lineId === l.lineId);
    l.printedDate = kind && /^\d{4}-\d\d-\d\d$/.test(day) ? { kind: kind as DateKind, date: day } : draft?.printedDate?.kind === 'unreadable' ? { kind: 'unreadable', date: null } : null;
  } else if (k === 'allergen') { const has = new Set(l.allergens ?? []); if ((el as HTMLInputElement).checked) has.add(v as never); else has.delete(v as never); l.allergens = has.size > 0 ? [...has] : null; l.allergenCheckExhausted = false; }
  else if (k === 'exhausted') { l.allergenCheckExhausted = (el as HTMLInputElement).checked; if (l.allergenCheckExhausted) l.allergens = null; }
  else if (k === 'spoilage') l.spoilage = v === 'true' ? ['damage'] : [];
  else if ((YES_NO as readonly string[]).includes(k)) Object.assign(l, { [k]: v === 'true' });
}

export function ruleRows(results: readonly RuleResult[], f: Fmt, nameOf: (id: string | null) => string): string {
  const bad = results.filter((r) => r.outcome !== 'PASS').sort((a, b) => (a.outcome === b.outcome ? 0 : a.outcome === 'BLOCK' ? -1 : 1));
  const failed = new Set(bad.map((r) => r.ruleId)), good = passedRules(results);
  return `${bad.length > 0 ? `<ul class="findings">${bad.map((r) => `<li class="${r.outcome.toLowerCase()}"><strong>${esc(describeResult(r, f.lang))}</strong><span class="note">${esc(f.s.ruleName(r.ruleId, f.c.rule[r.ruleId])).replace(esc(r.ruleId), `<bdi dir="ltr" class="rule-id">${esc(r.ruleId)}</bdi>`)}${nameOf(r.lineId)}</span></li>`).join('')}</ul>` : ''}
    <details class="passed" data-fold="passed"><summary>${failed.size > 0 ? f.s.passed(f.n(good.length)) : f.s.seeChecks}${icon('chevron')}</summary><ul>${good.map((r) => `<li>${icon('check')}<bdi dir="ltr" class="rule-id">${r}</bdi> ${esc(f.c.rule[r])}</li>`).join('')}</ul></details>`;
}
export const passedRules = (results: readonly RuleResult[]) => { const failed = new Set(results.filter((r) => r.outcome !== 'PASS').map((r) => r.ruleId)); return RULE_ORDER.filter((r) => !failed.has(r) && results.some((x) => x.ruleId === r)); };
/** The question that settles a warning, for a dispatcher. */
export function resolver(w: Warning, f: Fmt): string {
  const { s } = f;
  if (w.code === 'possible_mould' || w.code === 'possible_spoilage') return `<div><p>${s.mouldAsk}</p>${button('resolve', s.mouldNo, 'quiet', undefined, `${w.id}:not_present`)}${button('resolve', s.mouldYes, 'quiet', undefined, `${w.id}:confirmed`)}</div>`;
  if (w.code === 'safety_fact_changed') return `<div><p>${s.changedAsk}</p>${button('resolve', s.changedOk, 'quiet', undefined, `${w.id}:corrected`)}</div>`;
  if (w.code === 'unsupported_evidence' || w.code === 'low_confidence') return `<div><p>${esc(cap(describeWarning(w, f.lang)))}</p>${button('resolve', s.genericResolve, 'quiet', undefined, `${w.id}:corrected`)}</div>`;
  return '';
}
