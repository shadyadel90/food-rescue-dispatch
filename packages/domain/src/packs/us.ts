import { DISCLAIMER, DRY_BAKED, RISKY_FILLINGS, type PolicyPack } from './types.ts';

export const US_PACK: PolicyPack = {
  id: 'us-demo', version: '2026.12.1', jurisdiction: 'United States (federal concepts only)', countries: ['US'],
  status: 'CONFIGURABLE_DEMO_POLICY', disclaimer: DISCLAIMER,
  allowedItems: DRY_BAKED, blockedFillings: RISKY_FILLINGS,
  passedDate: { use_by: 'BLOCK', best_before: 'HOLD', unspecified: 'BLOCK' },
  maxAgeHours: 24,
  allergenScheme: { name: 'FDA major food allergens (9)', codes: ['milk', 'egg', 'fish', 'crustaceans', 'nuts', 'peanut', 'gluten_wheat', 'soy', 'sesame'] },
  requireNonprofitReceiver: true,
  notes: [{ code: 'good_samaritan', text: 'Placeholder for the Bill Emerson Good Samaritan Food Donation Act. The Act has conditions and exceptions, and it does not replace state or local health rules. This check records facts. It does not decide who is protected.' }],
  sources: [
    { label: '42 U.S.C. 1791', url: 'https://www.law.cornell.edu/uscode/text/42/1791', supports: 'Donor protection concept, its exception, and that state and local health rules still apply', checkedOn: '2026-12-23' },
    { label: 'FDA, sesame as the ninth major food allergen', url: 'https://www.fda.gov/food/food-allergies/faster-act-sesame-ninth-major-food-allergen', supports: 'The list of nine allergens', checkedOn: '2026-12-23' },
  ],
  unconfirmed: [
    'Texas and Austin pages were read for docs/country-notes.md, in part as unofficial copies.',
    'Blocking after a use by date, and holding after best before, are demo choices.',
    'The Act also covers some direct donations by businesses. The nonprofit check is a stricter demo choice.',
  ],
};
