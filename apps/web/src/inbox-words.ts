import type { Lang } from '@frd/domain';
import type { NoteKind } from './api.ts';

/** What to do, and nothing about the food, a place or a person. */
export interface InboxWords { title: string; lead: string; count: (n: string) => string; fresh: string; all: string; none: string; kinds: Record<NoteKind, string> }
export const INBOX: Record<Lang, InboxWords> = {
  en: {
    title: 'Your turn', lead: 'What waits for you. A note goes away when somebody has done it, and after 30 days.', count: (n) => `${n} new`, fresh: 'New', all: 'Mark all as read', none: 'Nothing waits for you.',
    kinds: { look: 'An offer needs a look', approve: 'An offer is ready to approve', receipt: 'Nobody has signed for a delivery', answer: 'An offer waits for your answer', receive: 'Food is on its way to you', run: 'A run is free to take', handover: 'A volunteer is coming for your food', joining: 'Somebody asks to join' },
  },
  ar: {
    title: 'دورك', lead: 'ما ينتظرك الآن. يختفي التنبيه عندما ينجزه أحد، أو بعد ثلاثين يومًا.', count: (n) => `${n} جديد`, fresh: 'جديد', all: 'اعتبرها كلها مقروءة', none: 'لا شيء ينتظرك.',
    kinds: { look: 'عرض يحتاج إلى مراجعة', approve: 'عرض جاهز للموافقة', receipt: 'لم يوقّع أحد على استلام طعام', answer: 'عرض ينتظر ردّكم', receive: 'طعام في الطريق إليكم', run: 'رحلة متاحة', handover: 'متطوع في الطريق لاستلام طعامك', joining: 'شخص يطلب الانضمام' },
  },
};
