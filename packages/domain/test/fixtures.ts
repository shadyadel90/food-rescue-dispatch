import type { LineFacts } from '../src/index.ts';
export const goodLine = (over: Partial<LineFacts> = {}): LineFacts => ({
  lineId: 'l1', itemCode: 'fino_roll', quantity: 40, unit: 'piece', fillings: [], needsChilling: false,
  bakedAt: '2026-12-23T04:00:00.000Z', printedDate: null, allergens: ['gluten_wheat'], allergenCheckExhausted: false,
  packaged: true, packagingDamaged: false, leftUnattended: false, servedBefore: false, homeMade: false,
  spoilage: [], qualityInspection: null, ...over,
});
