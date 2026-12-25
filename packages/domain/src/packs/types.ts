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
  /** Baked goods only. Applies to loose items, and to wrapped items with no printed date. */
  maxAgeHours: number;
  /** Cooked food, dairy and cut fruit or vegetables. Each number has a source in `sources`, or a line in `unconfirmed`. */
  temperature: { /** What people there read off a thermometer. The rules compare Celsius. */ scale: 'C' | 'F'; coldMaxC: number; hotMinC: number; /** The longest time warm: on a table, or on the way. */ roomMaxHours: number; /** The oldest cooked food that was kept in a fridge. */ cookedFridgeHours: number };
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
/** Everything the service takes. Filled and cream pastry stays out: nothing we read covers how it was kept in a bakery. */
export const TAKEN = [...DRY_BAKED, 'cooked_meal', 'rice_dish', 'soup', 'vegetables', 'fruit', 'cut_produce', 'milk', 'yogurt', 'cheese', 'tinned_food', 'dry_food'] as const satisfies readonly ItemCode[];
export const RISKY_FILLINGS = ['cream', 'custard', 'meat', 'cheese', 'egg', 'other'] as const satisfies readonly Filling[];
export const ANNEX_II = ['gluten_wheat', 'crustaceans', 'egg', 'fish', 'peanut', 'soy', 'milk', 'nuts', 'celery', 'mustard', 'sesame', 'sulphites', 'lupin', 'molluscs'] as const satisfies readonly Allergen[];
