import { ANNEX_II, DAIRY, DISCLAIMER, FREEZABLE, PREPARED, RAW_ANIMAL, RISKY_FILLINGS, SHELF, WHOLE_PRODUCE, type FoodRule, type PolicyPack } from './types.ts';

const CHARITIES = 'https://www.gov.uk/government/publications/food-safety-and-hygiene-guidance-for-food-banks-and-charities/food-safety-and-hygiene-guidance-for-food-banks-and-charities';
const DONATIONS = { label: 'Safe Catering pack supplement for Northern Ireland, food donations', url: 'https://assets.publishing.service.gov.uk/media/6a44dc29167a99cf0018da24/FSAI_Safe_Catering_NI_Food_Donations_-_Final_Web__1_.pdf', checkedOn: '2026-12-25' };
const FOODS: readonly FoodRule[] = [
  { items: [...PREPARED, ...DAIRY], keptAs: ['chilled'], maxC: 8, maxMinutesOut: 240, source: { label: 'Food hygiene for businesses, chilling and freezing', url: 'https://www.gov.uk/food-hygiene-businesses/chilling-and-freezing', supports: 'Chilled food at 8°C or below, and thrown away after 4 hours out of the fridge', checkedOn: '2026-12-25' } },
  { items: PREPARED, keptAs: ['hot'], minC: 63, review: 'advised_against', source: { ...DONATIONS, supports: 'Donating hot food is not recommended, because it is hard to keep it at 63°C or above on the way' } },
  { items: RAW_ANIMAL, keptAs: ['chilled'], maxC: 8, review: 'approval_may_be_needed', source: { ...DONATIONS, supports: 'Chilled donations below 8°C. Food of animal origin may need approval from the council, and carries more traceability information' } },
  { items: ['eggs'], keptAs: ['room', 'chilled'], maxC: 20, review: 'trip_not_covered', source: { label: 'Food safety guidance for food banks and charities, updated 28 Aug 2026', url: CHARITIES, supports: 'Eggs at an even temperature below 20°C. Nothing about the trip was found', checkedOn: '2026-12-25' } },
  { items: FREEZABLE, keptAs: ['frozen'], maxC: -18, review: 'trip_not_covered', source: { ...DONATIONS, supports: 'Frozen donations at or below -18°C, delivered fully frozen. No time out of the freezer is given' } },
  { items: WHOLE_PRODUCE, source: { label: 'Food safety guidance for food banks and charities, updated 28 Aug 2026', url: CHARITIES, supports: 'Unprepared, whole fresh fruit and vegetables need no use by or best before date', checkedOn: '2026-12-25' } },
  { items: SHELF, source: { ...DONATIONS, supports: 'Dried and canned food in its original, intact packaging, inside its date' } },
];

/** The UK has its own pack because it sets its own food law. It is not an alias of the EU pack. */
export const GB_PACK: PolicyPack = {
  id: 'gb-demo', version: '2026.12.2', jurisdiction: 'United Kingdom', countries: ['GB'],
  status: 'CONFIGURABLE_DEMO_POLICY', disclaimer: DISCLAIMER,
  foods: FOODS, riskyFillings: RISKY_FILLINGS,
  passedDate: { use_by: 'BLOCK', best_before: 'HOLD', unspecified: 'BLOCK' },
  maxAgeHours: 24,
  allergenScheme: { name: 'Food Standards Agency list of 14', codes: ANNEX_II },
  requireNonprofitReceiver: false,
  notes: [{ code: 'relabel', text: 'Loose food that is wrapped after donation may need a date and allergen label before it is handed out.' }],
  sources: [
    { label: 'Food safety guidance for food banks and charities, updated 28 Aug 2026', url: 'https://www.gov.uk/government/publications/food-safety-and-hygiene-guidance-for-food-banks-and-charities/food-safety-and-hygiene-guidance-for-food-banks-and-charities', supports: 'Supplying food after its use by date is an offence. Best before is about quality', checkedOn: '2026-12-23' },
    { label: 'The Food Safety and Hygiene (England) Regulations 2013, Schedule 4', url: 'https://www.legislation.gov.uk/uksi/2013/2996/schedule/4', supports: 'The law behind 8°C and 63°C. The other nations have their own regulations', checkedOn: '2026-12-25' },
    { label: 'FSA allergen technical guidance, updated 3 Nov 2026', url: 'https://www.gov.uk/government/publications/food-allergen-labelling-and-information-requirements-technical-guidance/food-allergen-labelling-and-information-requirements-technical-guidance', supports: 'The 14 allergens and allergen information duties', checkedOn: '2026-12-23' },
  ],
  unconfirmed: [
    'The guide lets eggs and meat move under conditions that this service cannot see, so they always wait for a review.',
    'Hot food below 63°C may be served for up to 2 hours under the law. The demo blocks it, which is stricter.',
    'Both guides cover England, Wales and Northern Ireland. For Scotland see docs/country-notes.md.',
    'The 24 hour limit for loose bread is a demo choice.',
  ],
};
