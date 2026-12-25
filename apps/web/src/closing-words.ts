import type { CloseReason, Lang } from '@frd/domain';

/** For a run that nobody at the charity signed for. Only the web app has this screen. */
export interface ClosingWords { overdue: string; end: string; sure: string; reasons: Record<CloseReason, string>; keep: string; ended: string; events: Record<string, string> }
export const CLOSING: Record<Lang, ClosingWords> = {
  en: {
    overdue: 'The volunteer took the food two hours ago or more, and nobody at the charity has signed. Call them first. They can still sign.',
    end: 'End the run without a signature', sure: 'Why does this run end? It cannot be opened again, and it is never counted as received.',
    reasons: { no_answer: 'The charity does not answer', not_delivered: 'The food did not arrive', other: 'Another reason' }, keep: 'Keep waiting',
    ended: 'A dispatcher ended this run. Nobody signed for the food.',
    events: { receipt_overdue: 'Nobody signed in time', closed_without_receipt: 'Ended without a signature' },
  },
  ar: {
    overdue: 'أخذ المتطوع الطعام منذ ساعتين أو أكثر، ولم يوقّع أحد في الجمعية. اتصل بهم أولًا، فما زال بإمكانهم التوقيع.',
    end: 'إنهاء الرحلة دون توقيع', sure: 'لماذا تنتهي هذه الرحلة؟ لا يمكن فتحها من جديد، ولا تُحسب أبدًا ضمن ما تم استلامه.',
    reasons: { no_answer: 'الجمعية لا ترد', not_delivered: 'لم يصل الطعام', other: 'سبب آخر' }, keep: 'انتظر',
    ended: 'أنهى المنسّق هذه الرحلة. لم يوقّع أحد على استلام الطعام.',
    events: { receipt_overdue: 'لم يوقّع أحد في الموعد', closed_without_receipt: 'انتهت دون توقيع' },
  },
};
