import type { Lang } from '@frd/domain';

/** Words for the practice area. The first line stands above every page of it. */
export interface PracticeWords { here: string; joining: string; area: string; partner: string; told: Record<'source' | 'destination', (code: string) => string> }
export const PRACTICE: Record<Lang, PracticeWords> = {
  en: {
    here: 'Practice. No real food moves here. Made-up partners take the other parts, each after about a minute.', joining: 'This is a practice area. No real food moves in it, and you are let in at once, a volunteer after the training.', area: 'practice', partner: 'made-up partner',
    told: { source: (c) => `The made-up donor says: ${c}`, destination: (c) => `The made-up charity says: ${c}` },
  },
  ar: {
    here: 'تدريب. لا يتحرك هنا طعام حقيقي. يقوم شركاء وهميون بباقي الأدوار، وكل منهم بعد نحو دقيقة.', joining: 'هذه منطقة تدريب. لا يتحرك فيها طعام حقيقي، وتُقبل فورًا، والمتطوع بعد التدريب.', area: 'تدريب', partner: 'شريك وهمي',
    told: { source: (c) => `يقول المتبرع الوهمي: ${c}`, destination: (c) => `تقول الجمعية الوهمية: ${c}` },
  },
};
