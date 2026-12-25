import type { Lang, Status } from '@frd/domain';

/** What a donor can have. The rules, the reader and the database know baked goods only, so the page stops at the others. */
export const FOOD_KINDS = ['baked', 'cooked', 'produce', 'dairy'] as const;
export type FoodKind = (typeof FOOD_KINDS)[number];

/** Words for the website and the dashboard. The walkthrough's words are in strings.ts. */
export interface SiteStrings {
  hero: string; heroText: string; start: string; openDesk: string; codeWord: string;
  slip: { from: string; to: string; food: string; checked: string };
  how: string; steps: { title: string; text: string }[];
  kinds: string; kindsText: string; kind: Record<FoodKind, string>; ready: string; waiting: string;
  kindAsk: string; noRules: (kind: string) => string; noRulesText: string; examples: string;
  askNo: (a: string, b: string) => string; next: string; previous: string; all: string; backstage: string; costs: string;
  proof: string; proofText: string; figures: { unsafe: string; invented: string; read: string }; of: (a: string, b: string) => string; allResults: string; real: string;
  desk: { title: (n: string, count: number) => string; groups: Record<'needs' | 'moving' | 'closed', string>; all: string; city: string; empty: string; cols: { no: string; offer: string; route: string; state: string }; status: Record<Status, string>; choose: string; back: string; open: string; waitingFor: string; moving: string; movingEmpty: string; now: string; numbers: string; place: string; offers: string; cost: string; perOffer: string; total: string; tests: string; testsMet: (a: string, b: string) => string; add: string; locked: string };
}
const en: SiteStrings = {
  hero: 'Good food left over? Pass it on.', heroText: 'One message from you, one question at a time. A nearby charity gets it.', start: 'Give food', openDesk: 'See the offers', codeWord: 'Handover code',
  slip: { from: 'From', to: 'To', food: 'Food', checked: 'Rules' },
  how: 'How it works', steps: [
    { title: 'Say what you have', text: 'A message in your own words.' },
    { title: 'Answer what is missing', text: 'One question at a time.' },
    { title: 'Fixed rules check it', text: 'Allow, hold or block. Nobody can override them.' },
    { title: 'A volunteer carries it', text: 'Your code proves the handover.' },
  ],
  kinds: 'What food?', kindsText: 'Each kind needs its own safety rules, from an official source and checked by an expert. Until it has them, it cannot be cleared here.', kind: { baked: 'Bread and baked goods', cooked: 'Cooked food', produce: 'Fruit and vegetables', dairy: 'Dairy' }, ready: 'Demo rules', waiting: 'No rules yet',
  kindAsk: 'What’s left today?', noRules: (k) => `${k}: not yet`, noRulesText: 'There are no checked safety rules for this kind, so nothing can be sent. Please do not enter it as baked goods.', examples: 'Try another example',
  askNo: (a, b) => `Question ${a} of ${b}`, next: 'Next', previous: 'Back', all: 'See every detail', backstage: 'How it was decided', costs: 'Numbers',
  proof: 'What the tests show, including what failed', proofText: 'From 48 typed cases read by an offline keyword reader. No AI model was called, so these say nothing about a model’s accuracy.', figures: { unsafe: 'unsafe offers reached Allow, even with a careless person confirming', invented: 'held-out cases where the reader invented a fact. The target is zero', read: 'details read correctly on held-out cases. The target is 85%, so this one still failed' }, of: (a, b) => `${a} of ${b}`, allResults: 'See every result', real: 'What is real here, and what is staged',
  desk: {
    title: (n, x) => (x === 0 ? 'Nothing needs you' : x === 1 ? '1 offer needs you' : `${n} offers need you`), groups: { needs: 'Needs a person', moving: 'On its way', closed: 'Closed' }, all: 'All cities', city: 'City', empty: 'Nothing here for this city.', cols: { no: 'No.', offer: 'Offer', route: 'From and to', state: 'State' },
    status: { CAPTURED: 'New', NEEDS_INFO: 'Waiting for the donor', READ_BACK: 'Waiting for the donor', ON_HOLD: 'On hold', BLOCKED: 'Blocked', IN_REVIEW: 'Approval needed', OFFERED: 'Waiting for the charity', DECLINED: 'Declined', ACCEPTED: 'Waiting for a volunteer', CLAIMED: 'At the donor', PICKED_UP: 'Going to the charity', RECEIVED: 'Received', REJECTED: 'Refused on arrival', EXPIRED: 'Expired', CANCELLED: 'Cancelled' },
    choose: 'Selected offer', back: 'Back to the list', open: 'Open this offer', waitingFor: 'Nothing for the dispatcher to do now.', moving: 'Runs in progress', movingEmpty: 'No run in progress for this city.', now: 'now', numbers: 'Reader cost and checks', place: 'City', offers: 'Offers', cost: 'Cost in micro-USD', perOffer: 'Typical offer', total: 'All cities', tests: 'Last test run', testsMet: (a, b) => `${a} of ${b} targets met`, add: 'New offer', locked: 'Code locked',
  },
};
const ar: SiteStrings = {
  hero: 'عندك طعام زائد؟ وصّله لمن يحتاجه.', heroText: 'رسالة واحدة منك، وسؤال واحد في كل مرة، ويصل إلى جمعية قريبة.', start: 'قدّم طعامًا', openDesk: 'شاهد العروض', codeWord: 'رمز التسليم',
  slip: { from: 'من', to: 'إلى', food: 'الطعام', checked: 'القواعد' },
  how: 'كيف يعمل', steps: [
    { title: 'قل ماذا عندك', text: 'رسالة بكلامك العادي.' },
    { title: 'أجب عن الناقص', text: 'سؤال واحد في كل مرة.' },
    { title: 'قواعد ثابتة تفحصه', text: 'مسموح أو معلّق أو ممنوع، ولا أحد يتجاوزها.' },
    { title: 'متطوع يوصله', text: 'رمزك يثبت التسليم.' },
  ],
  kinds: 'أي طعام؟', kindsText: 'كل نوع يحتاج إلى قواعد سلامة خاصة به، من مصدر رسمي وبمراجعة مختص. وحتى تتوفر، لا يمكن السماح به هنا.', kind: { baked: 'خبز ومخبوزات', cooked: 'طعام مطبوخ', produce: 'فاكهة وخضار', dairy: 'ألبان' }, ready: 'قواعد تجريبية', waiting: 'لا قواعد بعد',
  kindAsk: 'ماذا بقي اليوم؟', noRules: (k) => `${k}: ليس بعد`, noRulesText: 'لا توجد قواعد سلامة مراجعة لهذا النوع، فلا يمكن إرسال شيء. من فضلك لا تسجله كمخبوزات.', examples: 'جرّب مثالًا آخر',
  askNo: (a, b) => `السؤال ${a} من ${b}`, next: 'التالي', previous: 'السابق', all: 'اعرض كل التفاصيل', backstage: 'كيف صدر القرار', costs: 'الأرقام',
  proof: 'ماذا أظهرت الاختبارات، ومنها ما فشل', proofText: 'من ٤٨ حالة مكتوبة قرأها قارئ كلمات دون اتصال. لم يُستدعَ أي نموذج ذكاء اصطناعي، فلا تدل الأرقام على دقة نموذج.', figures: { unsafe: 'عرضًا غير آمن وصل إلى «مسموح»، حتى مع شخص يؤكد دون انتباه', invented: 'حالة محجوبة اخترع فيها القارئ معلومة. الهدف صفر', read: 'معلومة قُرئت صحيحة في الحالات المحجوبة. الهدف ٨٥٪، فهذا المقياس لم يتحقق بعد' }, of: (a, b) => `${a} من ${b}`, allResults: 'اعرض كل النتائج', real: 'ما هو حقيقي هنا وما هو تجريبي',
  desk: {
    title: (n, x) => (x === 0 ? 'لا شيء يحتاج إليك' : `عروض تحتاج إليك: ${n}`), groups: { needs: 'يحتاج إلى شخص', moving: 'في الطريق', closed: 'مغلق' }, all: 'كل المدن', city: 'المدينة', empty: 'لا يوجد شيء لهذه المدينة.', cols: { no: 'رقم', offer: 'العرض', route: 'من وإلى', state: 'الحالة' },
    status: { CAPTURED: 'جديد', NEEDS_INFO: 'في انتظار المتبرع', READ_BACK: 'في انتظار المتبرع', ON_HOLD: 'معلّق', BLOCKED: 'ممنوع', IN_REVIEW: 'يحتاج موافقة', OFFERED: 'في انتظار الجمعية', DECLINED: 'اعتذرت الجمعية', ACCEPTED: 'في انتظار متطوع', CLAIMED: 'عند المتبرع', PICKED_UP: 'في الطريق إلى الجمعية', RECEIVED: 'تم الاستلام', REJECTED: 'رُفض عند الوصول', EXPIRED: 'انتهى', CANCELLED: 'أُلغي' },
    choose: 'العرض المختار', back: 'عودة إلى القائمة', open: 'افتح هذا العرض', waitingFor: 'لا يوجد إجراء مطلوب من المنسّق الآن.', moving: 'رحلات جارية', movingEmpty: 'لا توجد رحلة جارية لهذه المدينة.', now: 'الآن', numbers: 'تكلفة القارئ والفحوص', place: 'المدينة', offers: 'العروض', cost: 'التكلفة بالميكرو دولار', perOffer: 'العرض المعتاد', total: 'كل المدن', tests: 'آخر تشغيل للاختبارات', testsMet: (a, b) => `تحقق ${a} من ${b} أهداف`, add: 'عرض جديد', locked: 'الرمز مقفل',
  },
};
export const SITE: Record<Lang, SiteStrings> = { ar, en };
