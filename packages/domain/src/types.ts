export type Decision = 'ALLOW' | 'HOLD' | 'BLOCK';
export type Role = 'donor' | 'dispatcher' | 'volunteer' | 'charity' | 'admin';
export type Actor =
  | { kind: 'human'; userId: string; role: Role }
  | { kind: 'system'; name: string }
  | { kind: 'model'; provider: string; model: string };

export const ITEM_CODES = [
  'fino_roll', 'flatbread', 'loaf', 'bread_roll', 'bagel', 'plain_croissant', 'biscuit', 'plain_pate', 'scone',
  'cream_cake', 'filled_pastry', 'cooked_meal', 'rice_dish', 'soup', 'vegetables', 'fruit', 'cut_produce', 'milk', 'yogurt', 'cheese', 'tinned_food', 'dry_food', 'other',
] as const;
export type ItemCode = (typeof ITEM_CODES)[number];

/** Whole produce and cut produce are apart, because only the cut kind has to stay cold. */
export const FOOD_TYPES = ['bakery', 'cooked', 'produce', 'cut_produce', 'dairy', 'packaged'] as const;
export type FoodType = (typeof FOOD_TYPES)[number];

export const UNITS = ['piece', 'box', 'bag', 'tray', 'kg', 'portion', 'crate'] as const;
export type Unit = (typeof UNITS)[number];

export const FILLINGS = ['cream', 'custard', 'meat', 'cheese', 'egg', 'other'] as const;
export type Filling = (typeof FILLINGS)[number];

export const ALLERGENS = [
  'gluten_wheat', 'milk', 'egg', 'sesame', 'nuts', 'peanut', 'soy', 'fish', 'crustaceans', 'molluscs', 'celery', 'mustard', 'lupin', 'sulphites',
] as const;
export type Allergen = (typeof ALLERGENS)[number];

export const SPOILAGE = ['mould', 'damp', 'off_smell', 'pests', 'damage'] as const;
export type Spoilage = (typeof SPOILAGE)[number];

/** Where the food has been since it was made, or since it was taken in. */
export const STORAGE = ['room', 'fridge', 'hot'] as const;
export type Storage = (typeof STORAGE)[number];

export type DateKind = 'use_by' | 'best_before' | 'unspecified';
export type PrintedDate = { kind: DateKind; date: string } | { kind: 'unreadable'; date: null };

/** One offered item. `null` always means "not known". It never means "no". */
export interface LineFacts {
  lineId: string;
  itemCode: ItemCode | null;
  quantity: number | null;
  unit: Unit | null;
  /** An empty list means a person said it is plain. */
  fillings: Filling[] | null;
  needsChilling: boolean | null;
  /** When it was baked, or cooked. */
  bakedAt: string | null;
  storage?: Storage | null;
  /** Read off a thermometer, in the fridge or in the food that is kept hot. */
  temperatureC?: number | null;
  /** Asked of dairy only. */
  pasteurised?: boolean | null;
  /** `null` means there is no printed date on the item. */
  printedDate: PrintedDate | null;
  allergens: Allergen[] | null;
  /** The donor was asked and does not know. Turns the R7 hold into a block. */
  allergenCheckExhausted: boolean;
  packaged: boolean | null;
  packagingDamaged: boolean | null;
  leftUnattended: boolean | null;
  servedBefore: boolean | null;
  homeMade: boolean | null;
  spoilage: Spoilage[] | null;
  qualityInspection: { by: string; at: string; ok: boolean } | null;
}

export const WARNING_CODES = [
  'quantity_conflict', 'quantity_range', 'unit_unclear', 'bake_time_ambiguous', 'label_unreadable', 'safety_fact_changed',
  'possible_mould', 'possible_spoilage', 'low_confidence', 'unsupported_evidence',
] as const;
export type WarningCode = (typeof WARNING_CODES)[number];
export interface OpenWarning { id: string; code: WarningCode; lineId: string | null }
export interface Warning extends OpenWarning {
  params: Record<string, string | number>;
  openedBy: Actor['kind'];
  resolvedBy: string | null;
  finding: 'confirmed' | 'not_present' | 'corrected' | null;
}
