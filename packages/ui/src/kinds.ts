import type { ItemCode, PolicyPack } from '@frd/domain';

/** The kinds of food a donor picks from, and the items that belong to each. A kind opens by itself once one of its items is in the city's pack. */
export const FOOD_KINDS = ['baked', 'cooked', 'produce', 'dairy', 'meat', 'packed'] as const;
export type FoodKind = (typeof FOOD_KINDS)[number];
const ITEMS: Record<FoodKind, readonly ItemCode[]> = {
  baked: ['fino_roll', 'flatbread', 'loaf', 'bread_roll', 'bagel', 'plain_croissant', 'biscuit', 'plain_pate', 'scone', 'cream_cake', 'filled_pastry'],
  cooked: ['cooked_meal'], produce: [], dairy: [], meat: [], packed: [],
};
export const kindOf = (item: ItemCode | null): FoodKind | null => FOOD_KINDS.find((k) => item !== null && ITEMS[k].includes(item)) ?? null;
/** True when the pack has rules for this kind. The screen never decides this on its own. */
export const hasRules = (kind: FoodKind, pack: PolicyPack): boolean => ITEMS[kind].some((i) => pack.allowedItems.includes(i));

/** What a person is asked, in order. A kind that leaves something out says so in `SKIP`; the rules still hold an offer when a fact they need is missing. */
export const QUESTIONS = ['item', 'amount', 'made', 'filling', 'label', 'allergens', 'packaged', 'needsChilling', 'packagingDamaged', 'leftUnattended', 'servedBefore', 'homeMade', 'spoilage'] as const;
export type QuestionKey = (typeof QUESTIONS)[number];
const SKIP: Partial<Record<FoodKind, readonly QuestionKey[]>> = {};
export const questionsFor = (item: ItemCode | null): readonly QuestionKey[] => { const kind = kindOf(item); return kind ? QUESTIONS.filter((q) => !SKIP[kind]?.includes(q)) : QUESTIONS; };
