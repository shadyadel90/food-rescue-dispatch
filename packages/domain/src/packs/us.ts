import { DISCLAIMER, RISKY_FILLINGS, TAKEN, type PolicyPack } from './types.ts';

export const US_PACK: PolicyPack = {
  id: 'us-demo', version: '2026.12.2', jurisdiction: 'United States (federal concepts only)', countries: ['US'],
  status: 'CONFIGURABLE_DEMO_POLICY', disclaimer: DISCLAIMER,
  allowedItems: TAKEN, blockedFillings: RISKY_FILLINGS,
  passedDate: { use_by: 'BLOCK', best_before: 'HOLD', unspecified: 'BLOCK' },
  maxAgeHours: 24,
  temperature: { scale: 'F', coldMaxC: 4.4, hotMinC: 60, roomMaxHours: 2, cookedFridgeHours: 72 },
  allergenScheme: { name: 'FDA major food allergens (9)', codes: ['milk', 'egg', 'fish', 'crustaceans', 'nuts', 'peanut', 'gluten_wheat', 'soy', 'sesame'] },
  requireNonprofitReceiver: true,
  notes: [{ code: 'good_samaritan', text: 'Placeholder for the Bill Emerson Good Samaritan Food Donation Act. The Act has conditions and exceptions, and it does not replace state or local health rules. This check records facts. It does not decide who is protected.' }],
  sources: [
    { label: '42 U.S.C. 1791', url: 'https://www.law.cornell.edu/uscode/text/42/1791', supports: 'Donor protection concept, its exception, and that state and local health rules still apply', checkedOn: '2026-12-23' },
    { label: 'FDA, sesame as the ninth major food allergen', url: 'https://www.fda.gov/food/food-allergies/faster-act-sesame-ninth-major-food-allergen', supports: 'The list of nine allergens', checkedOn: '2026-12-23' },
    { label: 'USDA, steps to keep food safe', url: 'https://www.fsis.usda.gov/food-safety/safe-food-handling-and-preparation/food-safety-basics/steps-keep-food-safe', supports: 'R4, R9 and R12: 2 hours at room temperature, hot at 140°F or warmer, cold at 40°F or colder, most cooked leftovers within 3 to 4 days, and no dented, leaking, bulging or rusted cans', checkedOn: '2026-12-25' },
    { label: 'FDA, selecting and serving produce safely', url: 'https://fda.gov/food/buy-store-serve-safe-food/selecting-and-serving-produce-safely', supports: 'R6 and R12: produce that is not bruised or damaged, and cut produce kept cold', checkedOn: '2026-12-25' },
    { label: 'FDA, the dangers of raw milk', url: 'https://www.fda.gov/food/buy-store-serve-safe-food/dangers-raw-milk-unpasteurized-milk-can-pose-serious-health-risk', supports: 'R13: milk that says pasteurized', checkedOn: '2026-12-25' },
  ],
  unconfirmed: [
    'The limits are from advice for homes: 40°F and 140°F. State and city health codes set their own for kitchens.',
    'Texas and Austin pages were read for docs/country-notes.md, in part as unofficial copies.',
    'Blocking after a use by date, and holding after best before, are demo choices.',
    'The Act also covers some direct donations by businesses. The nonprofit check is a stricter demo choice.',
  ],
};
