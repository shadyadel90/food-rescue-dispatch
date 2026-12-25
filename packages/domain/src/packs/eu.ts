import { ANNEX_II, DISCLAIMER, RISKY_FILLINGS, TAKEN, type PolicyPack } from './types.ts';

export const EU_PACK: PolicyPack = {
  id: 'eu-demo', version: '2026.12.2', jurisdiction: 'European Union',
  countries: ['AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE'],
  status: 'CONFIGURABLE_DEMO_POLICY', disclaimer: DISCLAIMER,
  allowedItems: TAKEN, blockedFillings: RISKY_FILLINGS,
  passedDate: { use_by: 'BLOCK', best_before: 'HOLD', unspecified: 'BLOCK' },
  maxAgeHours: 24,
  temperature: { scale: 'C', coldMaxC: 5, hotMinC: 60, roomMaxHours: 2, cookedFridgeHours: 48 },
  allergenScheme: { name: 'Regulation (EU) 1169/2011, Annex II (14)', codes: ANNEX_II },
  requireNonprofitReceiver: false,
  notes: [{ code: 'national_rules', text: 'Member states add their own donation rules. This pack does not cover them.' }],
  sources: [{
    label: 'EU guidelines on food donation, Commission Notice 2017/C 361/01', url: 'https://faolex.fao.org/docs/pdf/eur214110.pdf',
    supports: 'Food past use by may not be redistributed, food past best before may be if still safe, allergen information, one step back and one step forward traceability', checkedOn: '2026-12-23',
  }, {
    label: 'Lebensmittel spenden, BMEL guide, January 2024 (German)', url: 'https://zugutfuerdietonne.de/fileadmin/zgfdt/inhalt/Service/Materialdatein/23_BMEL_0010_ZgfdT_Leitfaden_Lebensmittel_spenden_210x297_barrierefrei_WEB_4.pdf',
    supports: 'Germany: past best before only after a check by the business, never past use by', checkedOn: '2026-12-23',
  }, { label: 'WHO Europe, food safety during summer', url: 'https://www.who.int/europe/news-room/fact-sheets/item/public-health-advice-on-food-safety-during-summer', supports: 'R12: cooked food no more than 2 hours at room temperature, cold below 5°C, hot above 60°C', checkedOn: '2026-12-25' }, { label: 'EFSA, raw drinking milk', url: 'https://www.efsa.europa.eu/en/press/news/150113', supports: 'R13: raw milk can carry harmful bacteria, and a cold chain does not remove them', checkedOn: '2026-12-25' }, { label: 'Food Standards Agency, how to chill, freeze and defrost food safely', url: 'https://www.gov.uk/government/publications/how-to-chill-freeze-and-defrost-food-safely/how-to-chill-freeze-and-defrost-food-safely', supports: 'R4: leftovers from a fridge within 48 hours', checkedOn: '2026-12-25' }],
  unconfirmed: ['The EU guidelines ask for an unbroken cold chain and give no single temperature. The figures here are from the World Health Organization, and the 48 hours in a fridge is borrowed from the UK. Member states set their own.', 'The 24 hour limit for loose bread is a demo choice, not an EU rule.', 'Germany was read for docs/country-notes.md. The other member states were not checked.'],
};
