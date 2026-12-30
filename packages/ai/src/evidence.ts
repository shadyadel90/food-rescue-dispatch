import type { ExtractedLine, Extraction, Field } from '@frd/domain';
import { numbers } from './offline-reader.ts';
import { normalize } from './text.ts';
import type { ExtractionInput } from './types.ts';

export interface Unsupported { line: number | null; field: string }
/** What may stand around a quote in the same word: an Arabic preposition and article, or a plural ending. */
const BEFORE = /(?:^|[^\p{L}])[وفبلك]?(?:ال|ل)?$/u, AFTER = /^(?:e?s|ات|ين|ه|ها|هم)?(?!\p{L})/u;
/** Whole words of the source, with a number or a word of two letters in them. */
function quoted(source: string, quote: string): boolean {
  if (!/\d|\p{L}{2}/u.test(quote)) return false;
  for (let i = source.indexOf(quote); i >= 0; i = source.indexOf(quote, i + 1)) {
    const before = source.slice(0, i), after = source.slice(i + quote.length);
    if ((/^\d/.test(quote) ? !/\d$/.test(before) : !/^\p{L}/u.test(quote) || BEFORE.test(before)) && (/\d$/.test(quote) ? !/^\d/.test(after) : !/\p{L}$/u.test(quote) || AFTER.test(after))) return true;
  }
  return false;
}
/** Is this count in the quote, in digits or in words? "120" can be said as 100 and 20, and 24 as 2 boxes of 12. */
function counted(quote: string, n: number): boolean {
  const found = numbers(quote.replace(/\bhundred\b/g, '100')).map((x) => x.value);
  if (found.length === 0) return n === 1 ? /\ban?\b/.test(quote) : n === 2 && /ين(?!\p{L})/u.test(quote); // "a cake", and the Arabic dual
  return found.includes(n) || found.reduce((a, b) => a + b) === n || found.reduce((a, b) => a * b) === n;
}
/** Removes any value whose quoted evidence is not really in the input. This catches invented facts without asking a model. */
export function dropUnsupported(ex: Extraction, input: ExtractionInput): { extraction: Extraction; unsupported: Unsupported[] } {
  const source = normalize([input.message, ...input.photos.map((p) => p.text ?? '')].join(' \n '));
  const supported = (f: Field<unknown>) => f.evidence !== null && quoted(source, normalize(f.evidence));
  const out = structuredClone(ex);
  const unsupported: Unsupported[] = [];
  out.lines.forEach((l, i) => {
    for (const k of Object.keys(l) as (keyof ExtractedLine)[]) {
      const f = l[k] as Field<unknown> & { min?: number | null; max?: number | null };
      const claims = f.value !== null || (f.min ?? null) !== null || (f.max ?? null) !== null;
      if (!claims || (supported(f) && (k !== 'quantity' || [f.value as number | null, f.min, f.max].every((n) => n == null || counted(normalize(f.evidence!), n))))) continue;
      unsupported.push({ line: i, field: k });
      Object.assign(f, { value: null, evidence: null, confidence: 'none' });
      if (k === 'quantity') Object.assign(f, { min: null, max: null });
    }
  });
  if (out.pickupBeforeHour.value !== null && !supported(out.pickupBeforeHour)) {
    unsupported.push({ line: null, field: 'pickupBeforeHour' });
    out.pickupBeforeHour = { value: null, evidence: null, confidence: 'none' };
  }
  return { extraction: out, unsupported };
}
