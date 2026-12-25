import type { Extraction, PhotoObservation } from './extraction.ts';
import { foodType, needsDate, requiredFacts } from './food.ts';
import { addDays, localParts, resolveBakeTime, zonedToUtc } from './time.ts';
import type { DateKind, LineFacts, PrintedDate, WarningCode } from './types.ts';

export interface DraftWarning { code: WarningCode; lineId: string | null; params: Record<string, string | number> }
export interface Draft { lines: LineFacts[]; warnings: DraftWarning[]; pickupWindowEnd: string | null }
export interface CaptureContext { capturedAt: string; timeZone: string; countryCode: string }

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const westernDigits = (s: string) => s.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));

/** Reads a date off label text. Numeric dates are day first, except in the US. Impossible dates return null. */
export function parsePrintedDate(raw: string, countryCode: string): { kind: DateKind; date: string } | null {
  const s = westernDigits(raw).toLowerCase();
  const kind: DateKind = /use\s*by|expir|\bexp\b|انتهاء|صلاحية/.test(s) ? 'use_by' : /best\s*(before|by|if used)|يفضل/.test(s) ? 'best_before' : 'unspecified';
  let y: number, m: number, d: number;
  const named = s.match(/(\d{1,2})\s+([a-z]{3})[a-z]*\.?,?\s+(\d{4})/) ;
  const namedUs = s.match(/([a-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})/);
  const iso = s.match(/(?<!\d)(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})(?!\d)/);
  const num = s.match(/(?<!\d)(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?!\d)/);
  if (named && MONTHS.includes(named[2]!)) [d, m, y] = [Number(named[1]), MONTHS.indexOf(named[2]!) + 1, Number(named[3])];
  else if (namedUs && MONTHS.includes(namedUs[1]!)) [d, m, y] = [Number(namedUs[2]), MONTHS.indexOf(namedUs[1]!) + 1, Number(namedUs[3])];
  else if (iso) [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  else if (num) {
    [d, m, y] = countryCode === 'US' ? [Number(num[2]), Number(num[1]), Number(num[3])] : [Number(num[1]), Number(num[2]), Number(num[3])];
    if (y < 100) y += 2000;
  } else return null;
  const date = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const check = new Date(`${date}T00:00:00Z`);
  return Number.isNaN(check.getTime()) || check.toISOString().slice(0, 10) !== date ? null : { kind, date };
}

/** Turns observations into a draft for a person to confirm. Where sources disagree the field stays empty. */
export function reconcile(ex: Extraction, photos: readonly PhotoObservation[], cap: CaptureContext): Draft {
  const warnings: DraftWarning[] = [];
  const warn = (code: WarningCode, lineId: string | null, params: DraftWarning['params'] = {}) => warnings.push({ code, lineId, params });
  if (ex.intent === 'not_offer') return { lines: [], warnings, pickupWindowEnd: null };

  const labels = photos.filter((p) => p.kind === 'label');
  const found = labels.map((p) => (p.readable && p.text ? parsePrintedDate(p.text, cap.countryCode) : null)), dates = found.filter((d) => d !== null);
  // Two labels: the earliest date is the one that matters.
  const earliest = dates.sort((a, b) => a.date.localeCompare(b.date))[0] ?? null;
  // A label whose date was not understood is not the same as no label. A person has to read it.
  const printed: PrintedDate | null = found.includes(null) ? { kind: 'unreadable', date: null } : earliest;
  const counts = [...new Set(photos.map((p) => p.count).filter((c) => c !== null))];

  const lines = ex.lines.map((x, i): LineFacts => {
    const lineId = `l${i + 1}`;
    let quantity = x.quantity.value;
    if (quantity === null && x.quantity.min !== null && x.quantity.max !== null) warn('quantity_range', lineId, { min: x.quantity.min, max: x.quantity.max });
    const only = ex.lines.length === 1 ? counts : [];
    const other = only.find((c) => quantity !== null && c !== quantity);
    if (other !== undefined && quantity !== null) { warn('quantity_conflict', lineId, { voice: quantity, photo: other }); quantity = null; }
    if (x.unit.value === 'sack') warn('unit_unclear', lineId, { unit: x.unit.evidence ?? 'sack' });

    const bake = resolveBakeTime(x.bakeDay.value, x.bakeHour.value, x.bakeMinute.value, cap.capturedAt, cap.timeZone);
    if (bake.ambiguous) warn('bake_time_ambiguous', lineId, {});
    if (printed?.kind === 'unreadable') warn('label_unreadable', lineId, earliest ? { read: earliest.date! } : {}); // the date that could be read is not lost
    const type = foodType(x.itemCode.value), baked = type === 'bakery' || type === null; // the chicken in "chicken and rice" is not a filling
    const storage = x.storage.value ?? (x.keptChilled.value === true ? 'fridge' : null);
    return {
      lineId, itemCode: x.itemCode.value, quantity, unit: x.unit.value === 'sack' ? null : x.unit.value,
      fillings: baked ? x.fillings.value : null, needsChilling: !baked ? null : x.keptChilled.value === true || (x.fillings.value ?? []).length > 0 ? true : x.fillings.value !== null ? false : null,
      bakedAt: bake.at, storage, temperatureC: x.temperatureC.value, pasteurised: x.pasteurised.value, printedDate: printed, allergens: x.allergens.value, allergenCheckExhausted: false,
      packaged: x.packaged.value, packagingDamaged: null, leftUnattended: null, servedBefore: null, homeMade: null, spoilage: null, qualityInspection: null,
    };
  });
  for (const p of photos) for (const s of p.suspectedSpoilage) warn(s === 'mould' ? 'possible_mould' : 'possible_spoilage', lines.length === 1 ? 'l1' : null, { photo: p.photoId, sign: s });

  let pickupWindowEnd: string | null = null;
  if (ex.pickupBeforeHour.value !== null) {
    const now = localParts(cap.capturedAt, cap.timeZone);
    const day = ex.pickupBeforeHour.value > now.hour ? now.date : addDays(now.date, 1);
    pickupWindowEnd = zonedToUtc(day, ex.pickupBeforeHour.value, 0, cap.timeZone);
  }
  return { lines, warnings, pickupWindowEnd };
}

export type QuestionField = 'itemCode' | 'bakedAt' | 'quantity' | 'unit' | 'labelPhoto' | 'fillings' | 'allergens' | 'packaged' | 'storage' | 'temperatureC' | 'pasteurised';
export interface Question { lineId: string; field: QuestionField }
export const MAX_QUESTIONS = 2;

/** At most two questions for an offer. After that a dispatcher phones, so a busy donor is not interrogated. */
export function nextQuestions(d: Draft, alreadyAsked = 0): Question[] {
  const out: Question[] = [];
  const order: QuestionField[] = ['itemCode', 'bakedAt', 'storage', 'temperatureC', 'pasteurised', 'quantity', 'unit', 'labelPhoto', 'fillings', 'allergens', 'packaged'];
  for (const field of order) for (const l of d.lines) {
    if ((l.fillings ?? []).length > 0) continue; // it will be blocked, so asking more wastes the donor's time
    const type = foodType(l.itemCode);
    const missing = field === 'labelPhoto' ? l.printedDate?.kind === 'unreadable' || (l.printedDate === null && needsDate(type))
      : (field === 'allergens' || (requiredFacts(l) as readonly string[]).includes(field)) && (l[field] ?? null) === null;
    if (missing) out.push({ lineId: l.lineId, field });
  }
  return out.slice(0, Math.max(0, MAX_QUESTIONS - alreadyAsked));
}
