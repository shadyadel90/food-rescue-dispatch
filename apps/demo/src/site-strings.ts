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
  desk: { title: string; lead: string; groups: Record<'needs' | 'moving' | 'closed', string>; all: string; city: string; empty: string; cols: { no: string; offer: string; route: string; state: string }; status: Record<Status, string>; choose: string; back: string; open: string; waitingFor: string; moving: string; movingEmpty: string; now: string; numbers: string; place: string; offers: string; cost: string; perOffer: string; total: string; tests: string; testsMet: (a: string, b: string) => string; add: string; locked: string };
}
const en: SiteStrings = {
  hero: 'Leftover bread, checked before it travels', heroText: 'A baker sends a message in everyday Arabic or English. A person confirms the facts, fixed rules decide whether the food may go, and a volunteer carries it to a charity.', start: 'Run an offer', openDesk: 'Open the dashboard', heroCaption: 'A docket from the demo. Pencil is what the reader proposed, ink is what a person confirmed, the stamp is the rules.',
  how: 'How an offer becomes a pickup', steps: [
    { title: 'The baker sends a message', text: 'No form to fill in at closing time. Photos can come with it.' },
    { title: 'A person confirms the facts', text: 'The reader drafts in pencil and asks two questions at most. The baker adds a short safety checklist and confirms in ink.' },
    { title: 'Fixed rules decide', text: 'Allow, hold or block. The same facts always give the same answer.' },
    { title: 'People carry it', text: 'A dispatcher approves, the charity accepts, and the baker’s code proves the handover.' },
  ], codeWord: 'Handover code',
  who: 'Who it is for', roles: [
    { icon: 'store', title: 'Bakeries', text: 'Send one message instead of phoning around. See who took the bread and when.' },
    { icon: 'headset', title: 'Dispatchers', text: 'See what waits for a decision, why something is on hold, and what is on the road.' },
    { icon: 'hand', title: 'Charities', text: 'Know what is coming, how old it is and which allergens it has before saying yes.' },
    { icon: 'bike', title: 'Volunteers', text: 'Take one run with a pickup time, a distance and a closing time.' },
  ],
  safety: 'Nobody can override the rules', safetyText: 'The AI part may read a message and raise a doubt. It has no command to approve. People cannot skip a rule either, because the code and the database have no such step.', attacks: 'Try to get past the rules',
  countries: 'One engine, a rule pack for each country', countriesText: 'Egypt, the European Union, the United Kingdom and the United States each have their own pack. They are demo policies and no expert has approved them.', comparePacks: 'Compare the packs',
  proof: 'What the tests show, including what failed', proofText: 'From 48 typed cases read by an offline keyword reader. No AI model was called, so these say nothing about a model’s accuracy.', figures: { unsafe: 'unsafe offers reached Allow, even with a careless person confirming', invented: 'held-out cases where the reader invented a fact. The target is zero, so this one failed', read: 'details read correctly on held-out cases. The target is 85%, so this one failed too' }, of: (a, b) => `${a} of ${b}`, allResults: 'See every result',
  real: 'What is real here, and what is staged', last: 'Follow one offer from message to receipt',
  desk: {
    title: 'Dispatcher’s desk', lead: 'Staged offers from three cities. Offers you run in the walkthrough appear here too.', groups: { needs: 'Needs a person', moving: 'On its way', closed: 'Closed' }, all: 'All cities', city: 'City', empty: 'Nothing here for this city.', cols: { no: 'No.', offer: 'Offer', route: 'From and to', state: 'State' },
    status: { CAPTURED: 'New', NEEDS_INFO: 'Waiting for the baker', READ_BACK: 'Waiting for the baker', ON_HOLD: 'On hold', BLOCKED: 'Blocked', IN_REVIEW: 'Approval needed', OFFERED: 'Waiting for the charity', DECLINED: 'Declined', ACCEPTED: 'Waiting for a volunteer', CLAIMED: 'At the bakery', PICKED_UP: 'Going to the charity', RECEIVED: 'Received', REJECTED: 'Refused on arrival', EXPIRED: 'Expired', CANCELLED: 'Cancelled' },
    choose: 'Selected offer', back: 'Back to the list', open: 'Open in the walkthrough', waitingFor: 'Nothing for the dispatcher to do now.', moving: 'Runs in progress', movingEmpty: 'No run in progress for this city.', now: 'now', numbers: 'Reader cost and checks', place: 'City', offers: 'Offers', cost: 'Cost in micro-USD', perOffer: 'Typical offer', total: 'All cities', tests: 'Last test run', testsMet: (a, b) => `${a} of ${b} targets met`, add: 'New offer', locked: 'Code locked',
  },
};
const ar: SiteStrings = {
  hero: 'خبز آخر اليوم، يُفحص قبل أن يتحرك', heroText: 'يرسل الفرن رسالة بالعامية أو الإنجليزية. يؤكد شخص البيانات، وتقرر قواعد ثابتة هل يُنقل الطعام، ثم يوصله متطوع إلى جمعية.', start: 'شغّل عرضًا', openDesk: 'افتح لوحة المتابعة', heroCaption: 'إذن من العرض التجريبي. الرصاص اقتراح القارئ، والحبر ما أكّده شخص، والختم قرار القواعد.',
  how: 'كيف يتحول العرض إلى رحلة', steps: [
    { title: 'يرسل الفرن رسالة', text: 'لا نموذج يملؤه وقت الإغلاق، ويمكن إرفاق صور.' },
    { title: 'يؤكد شخص البيانات', text: 'يكتب القارئ مسودة بالرصاص ويسأل سؤالين على الأكثر، ثم يكمل الفرن قائمة سلامة قصيرة ويؤكد بالحبر.' },
    { title: 'تقرر قواعد ثابتة', text: 'مسموح أو معلّق أو ممنوع. البيانات نفسها تعطي النتيجة نفسها دائمًا.' },
    { title: 'يوصله الناس', text: 'يوافق المنسّق وتقبل الجمعية، ويثبت رمز الفرن عملية التسليم.' },
  ], codeWord: 'رمز التسليم',
  who: 'لمن هذا', roles: [
    { icon: 'store', title: 'الأفران', text: 'رسالة واحدة بدل سلسلة مكالمات، مع معرفة من أخذ الخبز ومتى.' },
    { icon: 'headset', title: 'المنسّقون', text: 'يرون ما ينتظر قرارًا وسبب التعليق وما هو في الطريق.' },
    { icon: 'hand', title: 'الجمعيات', text: 'تعرف ما سيصل وعمره ومسببات الحساسية فيه قبل أن تقبل.' },
    { icon: 'bike', title: 'المتطوعون', text: 'رحلة واحدة بموعد استلام ومسافة وموعد إغلاق.' },
  ],
  safety: 'لا أحد يتجاوز القواعد', safetyText: 'يقرأ الذكاء الاصطناعي الرسالة ويثير الشك إن لزم، ولا يملك أمرًا للموافقة. ولا يستطيع الناس تخطي قاعدة أيضًا، لأن هذه الخطوة غير موجودة في الكود ولا في قاعدة البيانات.', attacks: 'حاول تجاوز القواعد',
  countries: 'محرّك واحد وحزمة قواعد لكل بلد', countriesText: 'لكل من مصر والاتحاد الأوروبي والمملكة المتحدة والولايات المتحدة حزمة خاصة. كلها سياسات تجريبية لم يعتمدها أي مختص.', comparePacks: 'قارن الحزم',
  proof: 'ماذا أظهرت الاختبارات، ومنها ما فشل', proofText: 'من ٤٨ حالة مكتوبة قرأها قارئ كلمات دون اتصال. لم يُستدعَ أي نموذج ذكاء اصطناعي، فلا تدل الأرقام على دقة نموذج.', figures: { unsafe: 'عرضًا غير آمن وصل إلى «مسموح»، حتى مع شخص يؤكد دون انتباه', invented: 'حالة محجوبة اخترع فيها القارئ معلومة. الهدف صفر، فهذا المقياس لم يتحقق', read: 'معلومة قُرئت صحيحة في الحالات المحجوبة. الهدف ٨٥٪، فهذا أيضًا لم يتحقق' }, of: (a, b) => `${a} من ${b}`, allResults: 'اعرض كل النتائج',
  real: 'ما هو حقيقي هنا وما هو تجريبي', last: 'تابع عرضًا واحدًا من الرسالة إلى التوقيع',
  desk: {
    title: 'مكتب المنسّق', lead: 'عروض تجريبية من ثلاث مدن. وما تشغّله في الجولة يظهر هنا أيضًا.', groups: { needs: 'يحتاج إلى شخص', moving: 'في الطريق', closed: 'مغلق' }, all: 'كل المدن', city: 'المدينة', empty: 'لا يوجد شيء لهذه المدينة.', cols: { no: 'رقم', offer: 'العرض', route: 'من وإلى', state: 'الحالة' },
    status: { CAPTURED: 'جديد', NEEDS_INFO: 'في انتظار الفرن', READ_BACK: 'في انتظار الفرن', ON_HOLD: 'معلّق', BLOCKED: 'ممنوع', IN_REVIEW: 'يحتاج موافقة', OFFERED: 'في انتظار الجمعية', DECLINED: 'اعتذرت الجمعية', ACCEPTED: 'في انتظار متطوع', CLAIMED: 'عند الفرن', PICKED_UP: 'في الطريق إلى الجمعية', RECEIVED: 'تم الاستلام', REJECTED: 'رُفض عند الوصول', EXPIRED: 'انتهى', CANCELLED: 'أُلغي' },
    choose: 'العرض المختار', back: 'عودة إلى القائمة', open: 'افتحه في الجولة', waitingFor: 'لا يوجد إجراء مطلوب من المنسّق الآن.', moving: 'رحلات جارية', movingEmpty: 'لا توجد رحلة جارية لهذه المدينة.', now: 'الآن', numbers: 'تكلفة القارئ والفحوص', place: 'المدينة', offers: 'العروض', cost: 'التكلفة بالميكرو دولار', perOffer: 'العرض المعتاد', total: 'كل المدن', tests: 'آخر تشغيل للاختبارات', testsMet: (a, b) => `تحقق ${a} من ${b} أهداف`, add: 'عرض جديد', locked: 'الرمز مقفل',
  },
};
export const SITE: Record<Lang, SiteStrings> = { ar, en };
