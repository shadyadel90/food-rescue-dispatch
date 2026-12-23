import type { Allergen, DateKind, Decision, Filling, ItemCode } from '../types.ts';

export interface PackSource { label: string; url: string; supports: string; checkedOn: string }

/**
 * Safety policy as data. The engine in rules.ts is the same for every country.
 * A pack can only choose between HOLD and BLOCK, so no pack can turn a failed rule into ALLOW.
 */
export interface PolicyPack {
  id: string;
  version: string;
  jurisdiction: string;
  countries: readonly string[];
  status: 'CONFIGURABLE_DEMO_POLICY';
  disclaimer: string;
  allowedItems: readonly ItemCode[];
  blockedFillings: readonly Filling[];
  passedDate: Readonly<Record<DateKind, Exclude<Decision, 'ALLOW'>>>;
  /** Applies to loose items, and to wrapped items with no printed date. */
  maxAgeHours: number;
  allergenScheme: { name: string; codes: readonly Allergen[] };
  requireNonprofitReceiver: boolean;
  notes: readonly { code: string; text: string }[];
  sources: readonly PackSource[];
  /** What the demo assumes and nobody has confirmed. */
  unconfirmed: readonly string[];
}

export const DISCLAIMER =
  'Configurable demo policy. Not legal or food-safety advice. A qualified person in the country must approve every rule before real food moves.';
export const DRY_BAKED = ['fino_roll', 'flatbread', 'loaf', 'bread_roll', 'bagel', 'plain_croissant', 'biscuit', 'plain_pate', 'scone'] as const satisfies readonly ItemCode[];
export const RISKY_FILLINGS = ['cream', 'custard', 'meat', 'cheese', 'egg', 'other'] as const satisfies readonly Filling[];
export const ANNEX_II = ['gluten_wheat', 'crustaceans', 'egg', 'fish', 'peanut', 'soy', 'milk', 'nuts', 'celery', 'mustard', 'sesame', 'sulphites', 'lupin', 'molluscs'] as const satisfies readonly Allergen[];
