import { ANNEX_II, DISCLAIMER, DRY_BAKED, RISKY_FILLINGS, type PolicyPack } from './types.ts';

/** The UK has its own pack because it sets its own food law. It is not an alias of the EU pack. */
export const GB_PACK: PolicyPack = {
  id: 'gb-demo', version: '2026.12.1', jurisdiction: 'United Kingdom', countries: ['GB'],
  status: 'CONFIGURABLE_DEMO_POLICY', disclaimer: DISCLAIMER,
  allowedItems: DRY_BAKED, blockedFillings: RISKY_FILLINGS,
  passedDate: { use_by: 'BLOCK', best_before: 'HOLD', unspecified: 'BLOCK' },
  maxAgeHours: 24,
  allergenScheme: { name: 'Food Standards Agency list of 14', codes: ANNEX_II },
  requireNonprofitReceiver: false,
  notes: [{ code: 'relabel', text: 'Loose food that is wrapped after donation may need a date and allergen label before it is handed out.' }],
  sources: [
    { label: 'Food safety guidance for food banks and charities, updated 28 Aug 2026', url: 'https://www.gov.uk/government/publications/food-safety-and-hygiene-guidance-for-food-banks-and-charities/food-safety-and-hygiene-guidance-for-food-banks-and-charities', supports: 'Supplying food after its use by date is an offence. Best before is about quality', checkedOn: '2026-12-23' },
    { label: 'FSA allergen technical guidance, updated 3 Nov 2026', url: 'https://www.gov.uk/government/publications/food-allergen-labelling-and-information-requirements-technical-guidance/food-allergen-labelling-and-information-requirements-technical-guidance', supports: 'The 14 allergens and allergen information duties', checkedOn: '2026-12-23' },
  ],
  unconfirmed: [
    'Both guides cover England, Wales and Northern Ireland. Scotland has its own guidance, which was not checked.',
    'The 24 hour limit for loose bread is a demo choice.',
  ],
};
