import { ANNEX_II, DISCLAIMER, DRY_BAKED, RISKY_FILLINGS, type PolicyPack } from './types.ts';

export const EU_PACK: PolicyPack = {
  id: 'eu-demo', version: '2026.12.1', jurisdiction: 'European Union',
  countries: ['AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE'],
  status: 'CONFIGURABLE_DEMO_POLICY', disclaimer: DISCLAIMER,
  allowedItems: DRY_BAKED, blockedFillings: RISKY_FILLINGS,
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
  unconfirmed: ['The 24 hour limit for loose bread is a demo choice, not an EU rule.', 'Germany was read for docs/country-notes.md. The other member states were not checked.'],
};
