export type Decision = 'ALLOW' | 'HOLD' | 'BLOCK';
export type Role = 'donor' | 'dispatcher' | 'volunteer' | 'charity' | 'admin';
export type Actor =
  | { kind: 'human'; userId: string; role: Role }
  | { kind: 'system'; name: string }
  | { kind: 'model'; provider: string; model: string };

export const ITEM_CODES = [
  'fino_roll', 'flatbread', 'loaf', 'bread_roll', 'bagel', 'plain_croissant', 'biscuit', 'plain_pate', 'scone',
  'cream_cake', 'filled_pastry', 'cooked_meal', 'sandwich', 'cut_produce', 'fruit', 'vegetables', 'milk', 'dairy', 'eggs',
  'raw_meat', 'raw_poultry', 'minced_meat', 'raw_fish', 'packaged_food', 'drinks', 'frozen_food', 'other',
] as const;
export type ItemCode = (typeof ITEM_CODES)[number];

export const FOOD_KINDS = ['dry_bakery', 'prepared', 'produce', 'dairy_eggs', 'meat_fish', 'packaged', 'drinks', 'frozen', 'other'] as const;
export type FoodKind = (typeof FOOD_KINDS)[number];
export const KIND_OF: Readonly<Record<ItemCode, FoodKind>> = {
  fino_roll: 'dry_bakery', flatbread: 'dry_bakery', loaf: 'dry_bakery', bread_roll: 'dry_bakery', bagel: 'dry_bakery', plain_croissant: 'dry_bakery', biscuit: 'dry_bakery', plain_pate: 'dry_bakery', scone: 'dry_bakery',
  cream_cake: 'prepared', filled_pastry: 'prepared', cooked_meal: 'prepared', sandwich: 'prepared', cut_produce: 'prepared',
  fruit: 'produce', vegetables: 'produce', milk: 'dairy_eggs', dairy: 'dairy_eggs', eggs: 'dairy_eggs',
  raw_meat: 'meat_fish', raw_poultry: 'meat_fish', minced_meat: 'meat_fish', raw_fish: 'meat_fish',
  packaged_food: 'packaged', drinks: 'drinks', frozen_food: 'frozen', other: 'other',
};
/** How the donor has kept the food until now. */
export const KEPT_AS = ['room', 'chilled', 'frozen', 'hot'] as const;
export type KeptAs = (typeof KEPT_AS)[number];

export const UNITS = ['piece', 'box', 'bag', 'tray', 'kg'] as const;
export type Unit = (typeof UNITS)[number];

export const FILLINGS = ['cream', 'custard', 'meat', 'cheese', 'egg', 'other'] as const;
export type Filling = (typeof FILLINGS)[number];

export const ALLERGENS = [
  'gluten_wheat', 'milk', 'egg', 'sesame', 'nuts', 'peanut', 'soy', 'fish', 'crustaceans', 'molluscs', 'celery', 'mustard', 'lupin', 'sulphites',
] as const;
export type Allergen = (typeof ALLERGENS)[number];

export const SPOILAGE = ['mould', 'damp', 'off_smell', 'pests', 'damage'] as const;
export type Spoilage = (typeof SPOILAGE)[number];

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
  /** When it was baked, cooked or made. */
  bakedAt: string | null;
  /** The next four are only asked for food that has to stay cold, frozen or hot. A person measures them. No reader ever fills in a temperature. */
  keptAs?: KeptAs | null;
  /** Of the food, in degrees Celsius. */
  tempC?: number | null;
  tempAt?: string | null;
  /** Minutes out of the fridge, the freezer or the hot cupboard so far. Zero means never. */
  minutesOut?: number | null;
  /** A dispatcher's look at food that no official rule clears. It settles that question only, never a limit or a missing fact. */
  review?: { by: string; at: string; ok: boolean } | null;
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
