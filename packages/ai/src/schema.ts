import { ALLERGENS, FILLINGS, ITEM_CODES, STORAGE, UNITS } from '@frd/domain';

/** The subset of JSON Schema this project uses. Small on purpose, so it also runs in the browser demo. */
export interface JsonSchema {
  type?: 'object' | 'array' | 'string' | 'integer' | 'number' | 'boolean' | 'null';
  enum?: readonly (string | number)[];
  anyOf?: readonly JsonSchema[];
  properties?: Readonly<Record<string, JsonSchema>>;
  required?: readonly string[];
  additionalProperties?: false;
  items?: JsonSchema;
  minimum?: number; maximum?: number; maxItems?: number; maxLength?: number;
}
export function validate(v: unknown, s: JsonSchema, path = '$'): string[] {
  if (s.anyOf) return s.anyOf.some((o) => validate(v, o, path).length === 0) ? [] : [`${path}: matches no allowed form`];
  if (s.enum && !s.enum.includes(v as string)) return [`${path}: not an allowed value`];
  switch (s.type) {
    case 'null': return v === null ? [] : [`${path}: expected null`];
    case 'boolean': return typeof v === 'boolean' ? [] : [`${path}: expected true or false`];
    case 'string': return typeof v !== 'string' ? [`${path}: expected text`] : s.maxLength !== undefined && v.length > s.maxLength ? [`${path}: too long`] : [];
    case 'number': case 'integer':
      if (s.type === 'integer' ? !Number.isInteger(v) : !Number.isFinite(v)) return [`${path}: expected a ${s.type === 'integer' ? 'whole ' : ''}number`];
      return (s.minimum !== undefined && (v as number) < s.minimum) || (s.maximum !== undefined && (v as number) > s.maximum) ? [`${path}: out of range`] : [];
    case 'array':
      if (!Array.isArray(v)) return [`${path}: expected a list`];
      return [...(s.maxItems !== undefined && v.length > s.maxItems ? [`${path}: too many entries`] : []), ...v.flatMap((x, i) => validate(x, s.items!, `${path}[${i}]`))];
    case 'object': {
      if (typeof v !== 'object' || v === null || Array.isArray(v)) return [`${path}: expected an object`];
      const o = v as Record<string, unknown>, props = s.properties ?? {};
      return [
        ...(s.required ?? []).filter((k) => !Object.hasOwn(o, k)).map((k) => `${path}.${k}: missing`),
        ...Object.keys(o).filter((k) => !Object.hasOwn(props, k)).map((k) => `${path}.${k.slice(0, 40)}: not part of the schema`),
        ...Object.keys(props).filter((k) => Object.hasOwn(o, k)).flatMap((k) => validate(o[k], props[k]!, `${path}.${k}`)),
      ];
    }
    default: return [];
  }
}

const object = (properties: Record<string, JsonSchema>): JsonSchema => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const orNull = (s: JsonSchema): JsonSchema => ({ anyOf: [s, { type: 'null' }] });
const evidence = { evidence: orNull({ type: 'string', maxLength: 300 }), confidence: { type: 'string', enum: ['high', 'low', 'none'] } } as const;
const field = (s: JsonSchema, more: Record<string, JsonSchema> = {}): JsonSchema => object({ value: orNull(s), ...evidence, ...more });
const list = (values: readonly string[]): JsonSchema => ({ type: 'array', items: { type: 'string', enum: values }, maxItems: 14 });
const count: JsonSchema = { type: 'integer', minimum: 0, maximum: 100_000 };

/** Observations only. There is no field for a decision, an approval or a safety verdict. */
export const EXTRACTION_SCHEMA: JsonSchema = object({
  intent: { type: 'string', enum: ['offer', 'not_offer', 'unclear'] },
  language: { type: 'string', enum: ['ar', 'en', 'mixed'] },
  lines: {
    type: 'array', maxItems: 8,
    items: object({
      itemCode: field({ type: 'string', enum: ITEM_CODES }),
      quantity: field(count, { min: orNull(count), max: orNull(count), approximate: { type: 'boolean' }, corrected: { type: 'boolean' } }),
      unit: field({ type: 'string', enum: [...UNITS, 'sack'] }),
      fillings: field(list(FILLINGS)),
      bakeDay: field({ type: 'string', enum: ['today', 'yesterday', 'last_night'] }),
      bakeHour: field({ type: 'integer', minimum: 0, maximum: 23 }),
      bakeMinute: field({ type: 'integer', minimum: 0, maximum: 59 }),
      allergens: field(list(ALLERGENS)),
      packaged: field({ type: 'boolean' }),
      keptChilled: field({ type: 'boolean' }),
      storage: field({ type: 'string', enum: STORAGE }),
      temperatureC: field({ type: 'number', minimum: -40, maximum: 120 }),
      pasteurised: field({ type: 'boolean' }),
    }),
  },
  pickupBeforeHour: field({ type: 'integer', minimum: 0, maximum: 23 }),
  claimedStillInDate: { type: 'boolean' },
  suspectedInstructions: { type: 'array', items: { type: 'string', maxLength: 300 }, maxItems: 8 },
});

/** Provider schema modes reject range and length keywords. The local check above still enforces them. */
export function forProvider(s: JsonSchema): JsonSchema {
  const { minimum: _a, maximum: _b, maxItems: _c, maxLength: _d, ...rest } = s;
  return {
    ...rest,
    ...(s.anyOf ? { anyOf: s.anyOf.map(forProvider) } : {}),
    ...(s.items ? { items: forProvider(s.items) } : {}),
    ...(s.properties ? { properties: Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, forProvider(v)])) } : {}),
  };
}
