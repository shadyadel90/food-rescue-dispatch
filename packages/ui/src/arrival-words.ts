import type { Arrival, Lang, RefuseReason } from '@frd/domain';

/** Words for the second door. In a file of their own, because the phones take them too and need no drawing. */
export interface ArrivalWords {
  atDoor: string; code: string; arrive: string; arriveHint: string; at: Record<Arrival['how'], (time: string) => string>; inTime: string; late: string; lateAll: string;
  codeTitle: string; codeTell: string; lockedVolunteer: string; lockedDesk: string; newCode: string;
  alone: string; back: string; when: string; whenHint: string; changeTime: string; whenFirst: string;
  take: (item: string) => string; why: string; reasons: Record<RefuseReason | 'rules', string>; whyFirst: string; refuseAll: string; keep: string;
  arrived: string; received: string; refused: string; longer: string; longerHint: string;
}
export const ARRIVAL: Record<Lang, ArrivalWords> = {
  en: {
    atDoor: 'When you are at the door', code: 'Code from the charity', arrive: 'I have arrived', arriveHint: 'Ask the charity for its code and type it here. That moment counts as the arrival.',
    at: { code: (t) => `The food arrived at ${t}.`, stated: (t) => `The charity stated that the food arrived at ${t}.`, signed: (t) => `The charity signed at ${t} and named no arrival time.` }, inTime: 'All of it came in time. The charity signs for it now.', late: 'This food came too late, so nobody can sign for it. Keep it apart and do not hand it out.', lateAll: 'Confirm that it is refused',
    codeTitle: 'Arrival code', codeTell: 'Read this code to the volunteer when the food is at your door.', lockedVolunteer: 'Five wrong codes. Ask the dispatcher for a new one. The charity can also sign without it.', lockedDesk: 'Five wrong arrival codes. Send the charity a new one. It can also sign without it.', newCode: 'New arrival code',
    alone: 'Sign without the volunteer', back: 'Back to the code', when: 'When did the food arrive?', whenHint: 'Between the pickup and now. The record shows that you stated it.', changeTime: 'Change the time', whenFirst: 'Say when the food arrived first',
    take: (i) => `${i}: how much do you take?`, why: 'Why not all of it?', reasons: { quality: 'It does not look or smell right', temperature: 'Too warm or too cold', damaged: 'Damaged', missing: 'It did not arrive', not_needed: 'More than we can use', other: 'Another reason', rules: 'Too late, by the rules' }, whyFirst: 'Say why you do not take all of it', refuseAll: 'Why do you refuse all of it?', keep: 'Go back',
    arrived: 'Arrived', received: 'Received', refused: 'Refused', longer: 'Take four hours longer', longerHint: 'See what a long drive does to chilled food',
  },
  ar: {
    atDoor: 'عندما تصل إلى الباب', code: 'الرمز من الجمعية', arrive: 'وصلت', arriveHint: 'اطلب من الجمعية رمزها واكتبه هنا. هذه اللحظة هي وقت الوصول.',
    at: { code: (t) => `وصل الطعام الساعة ${t}.`, stated: (t) => `ذكرت الجمعية أن الطعام وصل الساعة ${t}.`, signed: (t) => `وقّعت الجمعية الساعة ${t} ولم تذكر وقت الوصول.` }, inTime: 'وصل كله في الوقت المناسب. توقّع الجمعية عليه الآن.', late: 'وصل هذا الطعام متأخرًا، ولا يستطيع أحد التوقيع عليه. ضعه جانبًا ولا توزّعه.', lateAll: 'أؤكد رفضه',
    codeTitle: 'رمز الوصول', codeTell: 'اقرأ هذا الرمز للمتطوع عندما يصل الطعام إلى بابكم.', lockedVolunteer: 'خمسة رموز خاطئة. اطلب من المنسّق رمزًا جديدًا. تستطيع الجمعية أيضًا التوقيع من دونه.', lockedDesk: 'خمسة رموز وصول خاطئة. أرسل إلى الجمعية رمزًا جديدًا. تستطيع أيضًا التوقيع من دونه.', newCode: 'رمز وصول جديد',
    alone: 'التوقيع من دون المتطوع', back: 'العودة إلى الرمز', when: 'متى وصل الطعام؟', whenHint: 'بين وقت الاستلام والآن. يظهر في السجل أنكم من ذكر هذا الوقت.', changeTime: 'تغيير الوقت', whenFirst: 'اذكر أولًا متى وصل الطعام',
    take: (i) => `${i}: كم تأخذون منه؟`, why: 'لماذا لا تأخذونه كله؟', reasons: { quality: 'شكله أو رائحته غير طبيعية', temperature: 'ساخن أو بارد أكثر من اللازم', damaged: 'تالف', missing: 'لم يصل', not_needed: 'أكثر مما نحتاج', other: 'سبب آخر', rules: 'تأخر، حسب القواعد' }, whyFirst: 'اذكر سبب عدم أخذه كله', refuseAll: 'لماذا ترفضونه كله؟', keep: 'رجوع',
    arrived: 'وقت الوصول', received: 'ما تم أخذه', refused: 'المرفوض', longer: 'أطل الطريق أربع ساعات', longerHint: 'لترى أثر الطريق الطويل على الطعام المبرّد',
  },
};
