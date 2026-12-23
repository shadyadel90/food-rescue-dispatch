import type { ExtractedLine, Extraction, Field } from '@frd/domain';
import { normalize } from './text.ts';
import type { ExtractionInput } from './types.ts';

export interface Unsupported { line: number | null; field: string }
/** Removes any value whose quoted evidence is not really in the input. This catches invented facts without asking a model. */
export function dropUnsupported(ex: Extraction, input: ExtractionInput): { extraction: Extraction; unsupported: Unsupported[] } {
  const source = normalize([input.message, ...input.photos.map((p) => p.text ?? '')].join(' \n '));
  const supported = (f: Field<unknown>) => f.evidence !== null && normalize(f.evidence) !== '' && source.includes(normalize(f.evidence));
  const out = structuredClone(ex);
  const unsupported: Unsupported[] = [];
  out.lines.forEach((l, i) => {
    for (const k of Object.keys(l) as (keyof ExtractedLine)[]) {
      const f = l[k] as Field<unknown> & { min?: number | null; max?: number | null };
      const claims = f.value !== null || (f.min ?? null) !== null || (f.max ?? null) !== null;
      if (!claims || supported(f)) continue;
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
