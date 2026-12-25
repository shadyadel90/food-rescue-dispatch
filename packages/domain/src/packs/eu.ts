import { ANNEX_II, DISCLAIMER, FREEZABLE, RISKY_FILLINGS, SHELF, WHOLE_PRODUCE, type FoodRule, type PolicyPack } from './types.ts';

const DONATION = { label: 'EU guidelines on food donation, Commission Notice 2017/C 361/01', url: 'https://eur-lex.europa.eu/legal-content/EN/TXT/?toc=OJ:C:2017:361:TOC&uri=uriserv:OJ.C_.2017.361.01.0001.01.ENG', checkedOn: '2026-12-25' };
const HYGIENE = { label: 'Regulation (EC) 853/2004, Annex III', url: 'https://eur-lex.europa.eu/eli/reg/2004/853', checkedOn: '2026-12-25' };
const FOODS: readonly FoodRule[] = [
  { items: ['raw_meat'], keptAs: ['chilled'], maxC: 7, review: 'trip_not_covered', source: { ...HYGIENE, supports: 'Meat other than poultry and offal at 7°C or below, in storage and on the way' } },
  { items: ['raw_poultry'], keptAs: ['chilled'], maxC: 4, review: 'trip_not_covered', source: { ...HYGIENE, supports: 'Poultry at 4°C or below, also on the way' } },
  { items: ['minced_meat'], keptAs: ['chilled'], maxC: 2, review: 'trip_not_covered', source: { ...HYGIENE, supports: 'Minced meat chilled to 2°C or below' } },
  { items: FREEZABLE, keptAs: ['frozen'], maxC: -18, review: 'trip_not_covered', source: { label: 'Council Directive 89/108/EEC on quick-frozen foodstuffs, Articles 1 and 5', url: 'https://eur-lex.europa.eu/eli/dir/1989/108/oj/eng', supports: 'Quick-frozen food at -18°C or below. The tolerance of 3°C on the way is not used', checkedOn: '2026-12-25' } },
  { items: WHOLE_PRODUCE, source: { ...DONATION, supports: 'Fresh fruit and vegetables may be redistributed and need no best before date' } },
  { items: SHELF, source: { ...DONATION, supports: 'Food inside its date may be redistributed, with its label and allergen information' } },
];

export const EU_PACK: PolicyPack = {
  id: 'eu-demo', version: '2026.12.2', jurisdiction: 'European Union',
  countries: ['AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE'],
  status: 'CONFIGURABLE_DEMO_POLICY', disclaimer: DISCLAIMER,
  foods: FOODS, riskyFillings: RISKY_FILLINGS,
  passedDate: { use_by: 'BLOCK', best_before: 'HOLD', unspecified: 'BLOCK' },
  maxAgeHours: 24,
  allergenScheme: { name: 'Regulation (EU) 1169/2011, Annex II (14)', codes: ANNEX_II },
  requireNonprofitReceiver: false,
  notes: [{ code: 'national_rules', text: 'Member states add their own donation rules. This pack does not cover them.' }],
  sources: [{
    label: 'EU guidelines on food donation, Commission Notice 2017/C 361/01', url: 'https://faolex.fao.org/docs/pdf/eur214110.pdf',
    supports: 'Food past use by may not be redistributed, food past best before may be if still safe, allergen information, one step back and one step forward traceability', checkedOn: '2026-12-23',
  }, {
    label: 'Lebensmittel spenden, BMEL guide, January 2024 (German)', url: 'https://zugutfuerdietonne.de/fileadmin/zgfdt/inhalt/Service/Materialdatein/23_BMEL_0010_ZgfdT_Leitfaden_Lebensmittel_spenden_210x297_barrierefrei_WEB_4.pdf',
    supports: 'Germany: past best before only after a check by the business, never past use by', checkedOn: '2026-12-23',
  }],
  unconfirmed: [
    'No number for the whole EU was found for hot food, or for chilled meals, sandwiches and dairy. Member states set their own. These foods wait for a review.',
    'The rule for fresh fish is the temperature of melting ice, with no number, so fish waits for a review. Offal has a lower limit than other meat, 3°C, and belongs under "other".',
    'Regulation 853/2004 does not cover most shops. The donation guidelines apply its temperatures when food goes from one business to another.',
    'The 24 hour limit for loose bread is a demo choice, not an EU rule.', 'Germany was read for docs/country-notes.md. The other member states were not checked.'],
};
