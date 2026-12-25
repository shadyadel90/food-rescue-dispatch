import type { FoodType, ItemCode, LineFacts } from './types.ts';

/** Which kind of food an item is. The rules, the questions and the form all start from this. */
export const FOOD_TYPE: Record<ItemCode, FoodType | null> = {
  fino_roll: 'bakery', flatbread: 'bakery', loaf: 'bakery', bread_roll: 'bakery', bagel: 'bakery', plain_croissant: 'bakery', biscuit: 'bakery', plain_pate: 'bakery', scone: 'bakery', cream_cake: 'bakery', filled_pastry: 'bakery',
  cooked_meal: 'cooked', rice_dish: 'cooked', soup: 'cooked',
  vegetables: 'produce', fruit: 'produce', cut_produce: 'cut_produce',
  milk: 'dairy', yogurt: 'dairy', cheese: 'dairy',
  tinned_food: 'packaged', dry_food: 'packaged',
  other: null,
};
export const foodType = (code: ItemCode | null): FoodType | null => (code ? FOOD_TYPE[code] ?? null : null);
/** Kept hot or cold all the way, or it is not safe. */
export const needsTemperature = (t: FoodType | null): boolean => t === 'cooked' || t === 'cut_produce' || t === 'dairy';
/** Sold with a date on it, so a missing date is a missing fact. */
export const needsDate = (t: FoodType | null): boolean => t === 'dairy' || t === 'packaged';

const COMMON = ['itemCode', 'quantity', 'unit', 'packagingDamaged', 'leftUnattended', 'spoilage'] as const;
const FACTS = {
  bakery: ['itemCode', 'quantity', 'unit', 'fillings', 'needsChilling', 'bakedAt', 'packaged', 'packagingDamaged', 'leftUnattended', 'servedBefore', 'homeMade', 'spoilage'],
  cooked: [...COMMON, 'bakedAt', 'storage', 'servedBefore', 'homeMade'],
  produce: COMMON,
  cut_produce: [...COMMON, 'storage', 'servedBefore', 'homeMade'],
  dairy: [...COMMON, 'storage', 'pasteurised', 'packaged', 'servedBefore', 'homeMade'],
  packaged: [...COMMON, 'packaged', 'homeMade'],
} as const satisfies Record<FoodType, readonly (keyof LineFacts)[]>;
export type RequiredFact = (typeof FACTS)[FoodType][number] | 'temperatureC';

/** The facts a person has to state for this item. An item nobody has named yet is asked the longest list. */
export function requiredFacts(l: Pick<LineFacts, 'itemCode' | 'storage'>): readonly RequiredFact[] {
  const t = foodType(l.itemCode) ?? 'bakery';
  return needsTemperature(t) && (l.storage === 'fridge' || l.storage === 'hot') ? [...FACTS[t], 'temperatureC'] : FACTS[t];
}

/** People in the US read a thermometer in Fahrenheit. The facts are always stored in Celsius. */
export const toCelsius = (v: number, scale: 'C' | 'F'): number => Math.round((scale === 'F' ? ((v - 32) * 5) / 9 : v) * 10) / 10;
export const fromCelsius = (c: number, scale: 'C' | 'F'): number => (scale === 'F' ? Math.round((c * 9) / 5 + 32) : c);
