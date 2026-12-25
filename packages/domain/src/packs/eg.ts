import { ANNEX_II, DISCLAIMER, RISKY_FILLINGS, type PolicyPack } from './types.ts';

/** No food but dry baked goods clears by itself here. No official Egyptian number was found, and another country's number is not used in its place. */
export const EG_PACK: PolicyPack = {
  id: 'eg-demo', version: '2026.12.2', jurisdiction: 'Egypt', countries: ['EG'],
  status: 'CONFIGURABLE_DEMO_POLICY', disclaimer: DISCLAIMER,
  foods: [], riskyFillings: RISKY_FILLINGS,
  passedDate: { use_by: 'BLOCK', best_before: 'BLOCK', unspecified: 'BLOCK' },
  maxAgeHours: 24,
  allergenScheme: { name: 'EU list of 14, borrowed for the demo', codes: ANNEX_II },
  requireNonprofitReceiver: false,
  notes: [{
    code: 'draft_law',
    text: 'A draft food-waste law was sent to a joint committee on 15 Dec 2026, with no vote reported. It would protect good-faith donors and would require a licence for platforms that link food businesses with charities. It is not in force, so no rule here relies on it.',
  }],
  sources: [
    { label: 'Parlmany, 18 Dec 2026 (Arabic)', url: 'https://www.parlmany.com/News/2/623645/حوافز-ضريبية-للمتبرعين-وصندوق-لتمويل-مشروعات-التدوير-ملامح-مشروع-قانون', supports: 'The draft law note', checkedOn: '2026-12-23' },
    { label: 'Parlgate, 15 Dec 2026 (Arabic)', url: 'https://www.parlgate.com/97293', supports: 'The date the draft law went to committee', checkedOn: '2026-12-23' },
    { label: 'Singapore Food Agency, food donation guidelines', url: 'https://www.sfa.gov.sg/redirection-external-pages/food-donation-guidelines', supports: 'R3, R6, R8 and R9 as cautious defaults', checkedOn: '2026-12-23' },
  ],
  unconfirmed: [
    'No official Egyptian temperature or time limit was found for any other food. The rules of the National Food Safety Authority, Decision 11 of 2020, ask for a suitable temperature and give no number. They were read on 25 December 2026 in a copy on a law site, because the pages of the Authority did not open. So every such food waits for a review.',
    'No Egyptian time or temperature limit for donated baked goods was found. The 24 hour limit (R4) is an assumption.',
    'Use of the EU allergen list in Egypt is a demo choice.',
  ],
};
