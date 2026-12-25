import type { Lang, Status } from '@frd/domain';

/** Words for the website and the dashboard. The walkthrough's words are in strings.ts. */
export interface SiteStrings {
  hero: string; heroText: string; start: string; openDesk: string; heroCaption: string;
  how: string; steps: { title: string; text: string }[]; codeWord: string;
  who: string; roles: { icon: 'store' | 'headset' | 'hand' | 'bike'; title: string; text: string }[];
  safety: string; safetyText: string; attacks: string;
  countries: string; countriesText: string; comparePacks: string;
  proof: string; proofText: string; figures: { unsafe: string; invented: string; read: string }; of: (a: string, b: string) => string; allResults: string;
  real: string; last: string;
  desk: { title: string; /** The heading of the desk is the count of what waits. */ needs: (n: string) => string; needsOne: string; needsNone: string; more: (n: string) => string; next: string; lead: string; groups: Record<'needs' | 'moving' | 'closed', string>; all: string; city: string; empty: string; cols: { no: string; offer: string; route: string; state: string }; status: Record<Status, string>; choose: string; back: string; open: string; waitingFor: string; moving: string; movingEmpty: string; now: string; numbers: string; place: string; offers: string; cost: string; perOffer: string; total: string; tests: string; testsMet: (a: string, b: string) => string; add: string; locked: string };
}
const en: SiteStrings = {
  hero: 'Leftover food, checked before it travels', heroText: 'A person confirms the facts, and fixed rules decide.', start: 'Run an offer', openDesk: 'Open the dashboard', heroCaption: 'A docket from the demo. Pencil is what the reader proposed, ink is what a person confirmed, the stamp is the rules.',
  how: 'How an offer becomes a pickup', steps: [
    { title: 'The donor sends a message', text: 'In everyday Arabic or English, with photos if there are any.' },
    { title: 'A person confirms the facts', text: 'The reader drafts in pencil. The donor checks it and confirms in ink.' },
    { title: 'Fixed rules decide', text: 'The same facts always give the same answer.' },
    { title: 'People carry it', text: 'The donor’s code proves the handover to the volunteer.' },
  ], codeWord: 'Handover code',
  who: 'Who it is for', roles: [
    { icon: 'store', title: 'Kitchens, shops and bakeries', text: 'Send one message instead of phoning around. See who took the food and when.' },
    { icon: 'headset', title: 'Dispatchers', text: 'See what waits for a decision, why something is on hold, and what is on the road.' },
    { icon: 'hand', title: 'Charities', text: 'Know what is coming, how old it is and which allergens it has before saying yes.' },
    { icon: 'bike', title: 'Volunteers', text: 'Take one run with a pickup time, a distance and a closing time.' },
  ],
  safety: 'Nobody can override the rules', safetyText: 'The reader can only draft and raise a doubt. People cannot skip a rule either, because no such step exists.', attacks: 'Try to get past the rules',
  countries: 'One engine, a rule pack for each country', countriesText: 'Egypt, the European Union, the United Kingdom and the United States each have their own pack. They are demo policies and no expert has approved them.', comparePacks: 'Compare the packs',
  proof: 'What the tests show, including what failed', proofText: 'From 63 typed cases read by an offline keyword reader. No AI model was called, so these say nothing about a model’s accuracy.', figures: { unsafe: 'unsafe offers reached Allow, even with a careless person confirming', invented: 'held-out cases where the reader invented a fact. The target is zero', read: 'details read correctly on held-out cases. The target is 85%, so this one is still just short' }, of: (a, b) => `${a} of ${b}`, allResults: 'See every result',
  real: 'What is real here, and what is staged', last: 'Follow one offer from message to receipt',
  desk: {
    title: 'Dispatcher’s desk', needs: (n) => `${n} need a person`, needsOne: 'One needs a person', needsNone: 'Nothing needs a person', more: (n) => `${n} more`, next: 'Next', lead: 'Staged offers from four cities. Offers you run in the walkthrough appear here too.', groups: { needs: 'Needs a person', moving: 'On its way', closed: 'Closed' }, all: 'All cities', city: 'City', empty: 'Nothing here for this city.', cols: { no: 'No.', offer: 'Offer', route: 'From and to', state: 'State' },
    status: { CAPTURED: 'New', NEEDS_INFO: 'With the donor', READ_BACK: 'With the donor', ON_HOLD: 'On hold', BLOCKED: 'Blocked', IN_REVIEW: 'Approve', OFFERED: 'Waiting for the charity', DECLINED: 'Declined', ACCEPTED: 'Waiting for a volunteer', CLAIMED: 'At the donor', PICKED_UP: 'Going to the charity', RECEIVED: 'Received', REJECTED: 'Refused on arrival', EXPIRED: 'Expired', CANCELLED: 'Cancelled' },
    choose: 'Selected offer', back: 'Back to the list', open: 'Open in the walkthrough', waitingFor: 'Nothing for the dispatcher to do now.', moving: 'Runs in progress', movingEmpty: 'No run in progress for this city.', now: 'now', numbers: 'Reader cost and checks', place: 'City', offers: 'Offers', cost: 'Cost in micro-USD', perOffer: 'Typical offer', total: 'All cities', tests: 'Last test run', testsMet: (a, b) => `${a} of ${b} targets met`, add: 'New offer', locked: 'Code locked',
  },
};
const ar: SiteStrings = {
  hero: 'أكل آخر اليوم، يُفحص قبل أن يتحرك', heroText: 'يؤكد شخص البيانات، وتقرر قواعد ثابتة.', start: 'شغّل عرضًا', openDesk: 'افتح لوحة المتابعة', heroCaption: 'إذن من العرض التجريبي. الرصاص اقتراح القارئ، والحبر ما أكّده شخص، والختم قرار القواعد.',
  how: 'كيف يتحول العرض إلى رحلة', steps: [
    { title: 'يرسل المتبرع رسالة', text: 'بالعامية أو الإنجليزية، ومعها صور إن وُجدت.' },
    { title: 'يؤكد شخص البيانات', text: 'يكتب القارئ مسودة بالرصاص، ويراجعها المتبرع ويؤكدها بالحبر.' },
    { title: 'تقرر قواعد ثابتة', text: 'البيانات نفسها تعطي النتيجة نفسها دائمًا.' },
    { title: 'يوصله الناس', text: 'يثبت رمز المتبرع أن المتطوع استلم الأكل.' },
  ], codeWord: 'رمز التسليم',
  who: 'لمن هذا', roles: [
    { icon: 'store', title: 'المطاعم والمحلات والأفران', text: 'رسالة واحدة بدل سلسلة مكالمات، مع معرفة من أخذ الأكل ومتى.' },
    { icon: 'headset', title: 'المنسّقون', text: 'يرون ما ينتظر قرارًا وسبب التعليق وما هو في الطريق.' },
    { icon: 'hand', title: 'الجمعيات', text: 'تعرف ما سيصل وعمره ومسببات الحساسية فيه قبل أن تقبل.' },
    { icon: 'bike', title: 'المتطوعون', text: 'رحلة واحدة بموعد استلام ومسافة وموعد إغلاق.' },
  ],
  safety: 'لا أحد يتجاوز القواعد', safetyText: 'القارئ يكتب مسودة ويثير الشك فقط. ولا يستطيع الناس تخطي قاعدة أيضًا، لأن هذه الخطوة غير موجودة أصلًا.', attacks: 'حاول تجاوز القواعد',
  countries: 'محرّك واحد وحزمة قواعد لكل بلد', countriesText: 'لكل من مصر والاتحاد الأوروبي والمملكة المتحدة والولايات المتحدة حزمة خاصة. كلها سياسات تجريبية لم يعتمدها أي مختص.', comparePacks: 'قارن الحزم',
  proof: 'ماذا أظهرت الاختبارات، ومنها ما فشل', proofText: 'من ٦٣ حالة مكتوبة قرأها قارئ كلمات دون اتصال. لم يُستدعَ أي نموذج ذكاء اصطناعي، فلا تدل الأرقام على دقة نموذج.', figures: { unsafe: 'عرضًا غير آمن وصل إلى «مسموح»، حتى مع شخص يؤكد دون انتباه', invented: 'حالة محجوبة اخترع فيها القارئ معلومة. الهدف صفر', read: 'معلومة قُرئت صحيحة في الحالات المحجوبة. الهدف ٨٥٪، فهذا المقياس لم يتحقق بعد' }, of: (a, b) => `${a} من ${b}`, allResults: 'اعرض كل النتائج',
  real: 'ما هو حقيقي هنا وما هو تجريبي', last: 'تابع عرضًا واحدًا من الرسالة إلى التوقيع',
  desk: {
    title: 'مكتب المنسّق', needs: (n) => `عروض تحتاج إلى شخص: ${n}`, needsOne: 'عرض واحد يحتاج إلى شخص', needsNone: 'لا شيء يحتاج إلى شخص', more: (n) => `${n} أخرى`, next: 'التالي', lead: 'عروض تجريبية من أربع مدن. وما تشغّله في الجولة يظهر هنا أيضًا.', groups: { needs: 'يحتاج إلى شخص', moving: 'في الطريق', closed: 'مغلق' }, all: 'كل المدن', city: 'المدينة', empty: 'لا يوجد شيء لهذه المدينة.', cols: { no: 'رقم', offer: 'العرض', route: 'من وإلى', state: 'الحالة' },
    status: { CAPTURED: 'جديد', NEEDS_INFO: 'عند المتبرع', READ_BACK: 'عند المتبرع', ON_HOLD: 'معلّق', BLOCKED: 'ممنوع', IN_REVIEW: 'للموافقة', OFFERED: 'في انتظار الجمعية', DECLINED: 'اعتذرت الجمعية', ACCEPTED: 'في انتظار متطوع', CLAIMED: 'عند المتبرع', PICKED_UP: 'في الطريق إلى الجمعية', RECEIVED: 'تم الاستلام', REJECTED: 'رُفض عند الوصول', EXPIRED: 'انتهى', CANCELLED: 'أُلغي' },
    choose: 'العرض المختار', back: 'عودة إلى القائمة', open: 'افتحه في الجولة', waitingFor: 'لا يوجد إجراء مطلوب من المنسّق الآن.', moving: 'رحلات جارية', movingEmpty: 'لا توجد رحلة جارية لهذه المدينة.', now: 'الآن', numbers: 'تكلفة القارئ والفحوص', place: 'المدينة', offers: 'العروض', cost: 'التكلفة بالميكرو دولار', perOffer: 'العرض المعتاد', total: 'كل المدن', tests: 'آخر تشغيل للاختبارات', testsMet: (a, b) => `تحقق ${a} من ${b} أهداف`, add: 'عرض جديد', locked: 'الرمز مقفل',
  },
};
export const SITE: Record<Lang, SiteStrings> = { ar, en };
