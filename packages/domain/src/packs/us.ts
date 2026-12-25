import { DAIRY, DISCLAIMER, FREEZABLE, PREPARED, RAW_ANIMAL, RISKY_FILLINGS, SHELF, type FoodRule, type PolicyPack } from './types.ts';

const STEPS = { label: 'FDA, key steps for donating food', url: 'https://www.fda.gov/food/retail-food-industryregulatory-assistance-training/key-steps-donating-food-retail-food-establishments', checkedOn: '2026-12-25' };
const STORING = { label: 'FDA, are you storing food safely?', url: 'https://www.fda.gov/consumers/consumer-updates/are-you-storing-food-safely', checkedOn: '2026-12-25' };
/** FDA says two hours, and one hour above 90°F. This service does not know the air temperature, so it uses the hour. */
const OUT = 60;
const FOODS: readonly FoodRule[] = [
  { items: [...PREPARED, ...DAIRY, ...RAW_ANIMAL], keptAs: ['chilled'], maxC: 5, maxMinutesOut: OUT, source: { ...STEPS, supports: 'Cold food at 41°F (5°C) or below' } },
  { items: PREPARED, keptAs: ['hot'], minC: 57.2, maxMinutesOut: OUT, source: { ...STEPS, supports: 'Hot food at 135°F (57.2°C) or above' } },
  { items: ['eggs'], keptAs: ['chilled'], maxC: 7, maxMinutesOut: OUT, source: { label: 'FDA, key temperatures for egg safety', url: 'https://www.fda.gov/food/retail-food-industryregulatory-assistance-training/key-temperatures-egg-safety-food-service-operations-and-retail-food-stores', supports: 'Untreated shell eggs at 45°F (7°C)', checkedOn: '2026-12-25' } },
  { items: FREEZABLE, keptAs: ['frozen'], maxC: -18, review: 'trip_not_covered', source: { ...STORING, supports: 'A freezer at 0°F (-18°C). No time out of the freezer is given' } },
  { items: SHELF, source: { ...STEPS, supports: 'Unopened food in its original packaging' } },
];

export const US_PACK: PolicyPack = {
  id: 'us-demo', version: '2026.12.2', jurisdiction: 'United States (federal concepts only)', countries: ['US'],
  status: 'CONFIGURABLE_DEMO_POLICY', disclaimer: DISCLAIMER,
  foods: FOODS, riskyFillings: RISKY_FILLINGS,
  passedDate: { use_by: 'BLOCK', best_before: 'HOLD', unspecified: 'BLOCK' },
  maxAgeHours: 24,
  allergenScheme: { name: 'FDA major food allergens (9)', codes: ['milk', 'egg', 'fish', 'crustaceans', 'nuts', 'peanut', 'gluten_wheat', 'soy', 'sesame'] },
  requireNonprofitReceiver: true,
  notes: [{ code: 'good_samaritan', text: 'Placeholder for the Bill Emerson Good Samaritan Food Donation Act. The Act has conditions and exceptions, and it does not replace state or local health rules. This check records facts. It does not decide who is protected.' }],
  sources: [
    { label: '42 U.S.C. 1791', url: 'https://www.law.cornell.edu/uscode/text/42/1791', supports: 'Donor protection concept, its exception, and that state and local health rules still apply', checkedOn: '2026-12-23' },
    { ...STORING, supports: 'Perishable food out for no more than two hours, or one hour above 90°F' },
    { label: 'FDA, sesame as the ninth major food allergen', url: 'https://www.fda.gov/food/food-allergies/faster-act-sesame-ninth-major-food-allergen', supports: 'The list of nine allergens', checkedOn: '2026-12-23' },
  ],
  unconfirmed: [
    'The FDA page about time out of the fridge and about freezers is written for homes. The Food Code itself did not open far enough to be read.',
    'No federal rule about donating whole fruit and vegetables was found, so they wait for a review. State and local rules were not read.',
    'Texas and Austin pages were read for docs/country-notes.md, in part as unofficial copies.',
    'Blocking after a use by date, and holding after best before, are demo choices.',
    'The Act also covers some direct donations by businesses. The nonprofit check is a stricter demo choice.',
  ],
};
