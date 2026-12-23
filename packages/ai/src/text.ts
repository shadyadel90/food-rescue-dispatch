/** One spelling for matching: Western digits, no diacritics, common Arabic letter variants folded, single spaces. */
export const normalize = (s: string): string => s.toLowerCase()
  .replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[ؤئ]/g, 'ي')
  .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();
