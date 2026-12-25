import type { Allergen, DateKind, Decision, Filling, ItemCode, KeptAs } from '../types.ts';

export interface PackSource { label: string; url: string; supports: string; checkedOn: string }

/** Why food with an official rule still needs a dispatcher to look. */
export type ReviewReason = 'trip_not_covered' | 'advised_against' | 'approval_may_be_needed';
/**
 * What an official source says about one kind of food, kept in one way. Every number is read on the authority's own page.
 * Food with no entry is accepted, but it waits for a dispatcher's review.
 */
export interface FoodRule {
  items: readonly ItemCode[];
  /** Left out where the source sets no temperature, as for whole fruit or tins. */
  keptAs?: readonly KeptAs[];
  minC?: number;
  maxC?: number;
  /** The longest time out of the fridge or off the heat. The drive counts too. */
  maxMinutesOut?: number;
  /** Set when the numbers above can stop the food but are not enough to clear it. */
  review?: ReviewReason;
  source: PackSource;
}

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
  foods: readonly FoodRule[];
  /** Bread with one of these is no longer dry. It is treated as prepared food. */
  riskyFillings: readonly Filling[];
  passedDate: Readonly<Record<DateKind, Exclude<Decision, 'ALLOW'>>>;
  /** Dry baked goods only. Applies to loose items, and to wrapped items with no printed date. */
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
export const PREPARED = ['cream_cake', 'filled_pastry', 'cooked_meal', 'sandwich', 'cut_produce'] as const satisfies readonly ItemCode[];
export const DAIRY = ['milk', 'dairy'] as const satisfies readonly ItemCode[];
export const RAW_ANIMAL = ['raw_meat', 'raw_poultry', 'minced_meat', 'raw_fish'] as const satisfies readonly ItemCode[];
export const WHOLE_PRODUCE = ['fruit', 'vegetables'] as const satisfies readonly ItemCode[];
export const SHELF = ['packaged_food', 'drinks'] as const satisfies readonly ItemCode[];
export const FREEZABLE = ['frozen_food', ...PREPARED, ...RAW_ANIMAL] as const satisfies readonly ItemCode[];
export const RISKY_FILLINGS = ['cream', 'custard', 'meat', 'cheese', 'egg', 'other'] as const satisfies readonly Filling[];
export const ANNEX_II = ['gluten_wheat', 'crustaceans', 'egg', 'fish', 'peanut', 'soy', 'milk', 'nuts', 'celery', 'mustard', 'sesame', 'sulphites', 'lupin', 'molluscs'] as const satisfies readonly Allergen[];
