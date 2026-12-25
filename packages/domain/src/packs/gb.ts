import { ANNEX_II, DISCLAIMER, RISKY_FILLINGS, TAKEN, type PolicyPack } from './types.ts';

/** The UK has its own pack because it sets its own food law. It is not an alias of the EU pack. */
export const GB_PACK: PolicyPack = {
  id: 'gb-demo', version: '2026.12.2', jurisdiction: 'United Kingdom', countries: ['GB'],
  status: 'CONFIGURABLE_DEMO_POLICY', disclaimer: DISCLAIMER,
  allowedItems: TAKEN, blockedFillings: RISKY_FILLINGS,
  passedDate: { use_by: 'BLOCK', best_before: 'HOLD', unspecified: 'BLOCK' },
  maxAgeHours: 24,
  temperature: { scale: 'C', coldMaxC: 8, hotMinC: 63, roomMaxHours: 2, cookedFridgeHours: 48 },
  allergenScheme: { name: 'Food Standards Agency list of 14', codes: ANNEX_II },
  requireNonprofitReceiver: false,
  notes: [{ code: 'relabel', text: 'Loose food that is wrapped after donation may need a date and allergen label before it is handed out.' }],
  sources: [
    { label: 'Food safety guidance for food banks and charities, updated 28 Aug 2026', url: 'https://www.gov.uk/government/publications/food-safety-and-hygiene-guidance-for-food-banks-and-charities/food-safety-and-hygiene-guidance-for-food-banks-and-charities', supports: 'Supplying food after its use by date is an offence. Best before is about quality', checkedOn: '2026-12-23' },
    { label: 'FSA allergen technical guidance, updated 3 Nov 2026', url: 'https://www.gov.uk/government/publications/food-allergen-labelling-and-information-requirements-technical-guidance/food-allergen-labelling-and-information-requirements-technical-guidance', supports: 'The 14 allergens and allergen information duties', checkedOn: '2026-12-23' },
    { label: 'Food Standards Agency, hot holding', url: 'https://www.food.gov.uk/sites/default/files/media/document/sfbb-caterer-cooking-06-hot-holding_0.pdf', supports: 'R12: hot food at 63°C or above, and up to two hours below it, once', checkedOn: '2026-12-25' },
    { label: 'Food Standards Agency, chilled storage and display', url: 'https://www.food.gov.uk/sites/default/files/media/document/sfbb-chilling-01-chilled-storage-and-display_2.pdf', supports: 'R12: chilled food at 8°C or below by law. It may be out for up to four hours, once', checkedOn: '2026-12-25' },
    { label: 'Food Standards Agency, how to chill, freeze and defrost food safely', url: 'https://www.gov.uk/government/publications/how-to-chill-freeze-and-defrost-food-safely/how-to-chill-freeze-and-defrost-food-safely', supports: 'R4: leftovers from a fridge within 48 hours', checkedOn: '2026-12-25' },
    { label: 'Food Standards Scotland, raw milk', url: 'https://www.foodstandards.gov.scot/consumer-advice/know-the-facts/know-the-food-facts-raw-milk', supports: 'R13: raw milk and cream may contain harmful bacteria', checkedOn: '2026-12-25' },
  ],
  unconfirmed: [
    'Two hours is used for hot and for cold food on the way. The guidance allows four hours for cold food, so this is the stricter choice.',
    'Both guides cover England, Wales and Northern Ireland. For Scotland see docs/country-notes.md.',
    'The 24 hour limit for loose bread is a demo choice.',
  ],
};
