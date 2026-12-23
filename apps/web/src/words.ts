import type { Lang, Role } from '@frd/domain';

/** Words that only the app needs. The rest come from @frd/ui, so the app and the demo call things by the same name. */
export interface Words {
  signIn: string; branch: string; branchHint: string; login: string; password: string; signOut: string; signInErrors: Record<string, string>; ended: string;
  title: Record<Role, string>; groups: Record<Role, { mine: string; others: string }>; closed: string; more: string;
  empty: Record<Role, string>; emptyOthers: string; emptyClosed: string; pick: string;
  loading: string; failed: string; failedHint: string; retry: string; trace: string;
  offline: (time: string) => string; offlineNew: string; queued: (n: string) => string; back: string; needsNet: string;
  ask: string; askHint: string; send: string; sending: string; sent: string; notOffer: string; byHand: string;
  waits: Record<'donor' | 'charity' | 'volunteer' | 'dispatcher', string>; state: string; stateHint: string; withdraw: string; withdrawSure: string; yes: string; keep: string;
  colleague: string; release: string; codeTell: string; changed: string; show: string; settled: string; travelling: string; notHere: string;
  totals: string; day: string; offers: string; received: string; stopped: string; turned: string; open: string; download: string; downloadHint: string; readOnly: string; reader: Record<'offline' | 'live', string>; staged: string;
}
const en: Words = {
  signIn: 'Sign in', branch: 'Branch', branchHint: 'The short name of your branch, such as alexandria', login: 'Login', password: 'Password', signOut: 'Sign out',
  signInErrors: { sign_in_failed: 'The branch, the login or the password is wrong.', too_many_tries: 'Too many wrong passwords. Try again in 15 minutes.', offline: 'You are offline. Sign in when the connection is back.', other: 'Signing in did not work. Try again.' }, ended: 'You were signed out. Sign in to go on.',
  title: { donor: 'Your offers', dispatcher: 'Offers to decide', charity: 'Food on its way to you', volunteer: 'Runs', admin: 'All offers' },
  groups: { donor: { mine: 'Needs you', others: 'With others now' }, dispatcher: { mine: 'Needs you', others: 'With others now' }, charity: { mine: 'Needs you', others: 'On the way' }, volunteer: { mine: 'Your run', others: 'Free to take' }, admin: { mine: 'Needs you', others: 'Open' } },
  closed: 'Closed', more: 'Show older offers',
  empty: { donor: 'Nothing is waiting for you. Write down what is left and send it.', dispatcher: 'Nothing is waiting for a decision.', charity: 'No offer is waiting for your answer.', volunteer: 'You have no run. Take one from the list below.', admin: '' }, emptyOthers: 'Nothing here now.', emptyClosed: 'Nothing has been closed yet.', pick: 'Choose an offer from the list.',
  loading: 'Loading your offers', failed: 'The offers did not load.', failedHint: 'What you sent before is safe. Try again in a moment.', retry: 'Try again', trace: 'If it keeps failing, give this number to support:',
  offline: (t) => `You are offline. This is how things were at ${t}.`, offlineNew: 'You can still write an offer. It waits on this device and is sent once.', queued: (n) => `Waiting to be sent: ${n}`, back: 'Back to the list', needsNet: 'This needs a connection.',
  ask: 'What is left today?', askHint: 'What it is, how many, when it was baked, whether it is wrapped. Write it as you would in a text.', send: 'Send the offer', sending: 'Reading it', sent: 'Check what was understood, then confirm it.', notOffer: 'That did not read as an offer of food, so nothing was created.', byHand: 'The message could not be read. Fill in the facts yourself.',
  waits: { donor: 'The baker has not confirmed the facts yet.', charity: 'Waiting for the charity to answer.', volunteer: 'Waiting for a volunteer to take it.', dispatcher: 'A dispatcher looks at it next.' }, state: 'State the facts yourself', stateHint: 'After a phone call, for example. A colleague then has to approve.', withdraw: 'Withdraw the offer', withdrawSure: 'Withdraw it? This cannot be undone.', yes: 'Withdraw', keep: 'Keep it',
  colleague: 'You stated the facts or settled a doubt on this offer, so a colleague has to approve it.', release: 'Give the run back', codeTell: 'Read this code to the volunteer once the food is in their hands.', changed: 'This offer changed while you were typing.', show: 'Show the new version', settled: 'Nothing is needed from you now.', travelling: 'The volunteer has the food and is on the way.', notHere: 'This offer is no longer in your list.',
  totals: 'The last 14 days', day: 'Day', offers: 'Offers', received: 'Received', stopped: 'Blocked by the rules', turned: 'Refused or ended', open: 'Still open', download: 'Download for a spreadsheet', downloadHint: 'One row for each item. No names.', readOnly: 'You can look at everything here. Decisions belong to the dispatchers.', reader: { offline: 'Messages are read by an offline keyword reader, not an AI model.', live: 'Messages are read by an AI model. It only drafts.' }, staged: 'Demo rules, not food-safety advice.',
};
const ar: Words = {
  signIn: 'تسجيل الدخول', branch: 'الفرع', branchHint: 'الاسم المختصر لفرعك، مثل alexandria', login: 'اسم الدخول', password: 'كلمة المرور', signOut: 'خروج',
  signInErrors: { sign_in_failed: 'الفرع أو اسم الدخول أو كلمة المرور غير صحيح.', too_many_tries: 'محاولات خاطئة كثيرة. حاول بعد ١٥ دقيقة.', offline: 'لا يوجد اتصال. سجّل الدخول عند عودته.', other: 'لم ينجح تسجيل الدخول. حاول مرة أخرى.' }, ended: 'انتهت جلستك. سجّل الدخول للمتابعة.',
  title: { donor: 'عروضك', dispatcher: 'عروض تنتظر القرار', charity: 'طعام في طريقه إليكم', volunteer: 'الرحلات', admin: 'كل العروض' },
  groups: { donor: { mine: 'ينتظرك', others: 'عند غيرك الآن' }, dispatcher: { mine: 'ينتظرك', others: 'عند غيرك الآن' }, charity: { mine: 'ينتظركم', others: 'في الطريق' }, volunteer: { mine: 'رحلتك', others: 'رحلات متاحة' }, admin: { mine: 'ينتظرك', others: 'مفتوح' } },
  closed: 'مغلق', more: 'اعرض عروضًا أقدم',
  empty: { donor: 'لا شيء ينتظرك. اكتب ما تبقّى وأرسله.', dispatcher: 'لا يوجد عرض ينتظر قرارًا.', charity: 'لا يوجد عرض ينتظر ردّكم.', volunteer: 'ليست لديك رحلة. خذ واحدة من القائمة بالأسفل.', admin: '' }, emptyOthers: 'لا شيء هنا الآن.', emptyClosed: 'لم يُغلق أي عرض بعد.', pick: 'اختر عرضًا من القائمة.',
  loading: 'جارٍ تحميل عروضك', failed: 'لم يتم تحميل العروض.', failedHint: 'ما أرسلته من قبل محفوظ. حاول بعد لحظات.', retry: 'حاول مرة أخرى', trace: 'إذا تكرر الخطأ فأعطِ الدعم هذا الرقم:',
  offline: (t) => `لا يوجد اتصال. هذه هي الحال كما كانت الساعة ${t}.`, offlineNew: 'يمكنك كتابة عرض الآن. يبقى على هذا الجهاز ويُرسَل مرة واحدة.', queued: (n) => `في انتظار الإرسال: ${n}`, back: 'عودة إلى القائمة', needsNet: 'هذه الخطوة تحتاج إلى اتصال.',
  ask: 'ماذا تبقّى اليوم؟', askHint: 'النوع والعدد ووقت الخَبز وهل هو مغلّف. اكتبها كما تكتب رسالة عادية.', send: 'أرسل العرض', sending: 'جارٍ القراءة', sent: 'راجع ما فُهم ثم أكّده.', notOffer: 'لا تبدو هذه الرسالة عرضًا لطعام، ولم يُسجَّل أي شيء.', byHand: 'تعذّرت قراءة الرسالة. اكتب البيانات بنفسك.',
  waits: { donor: 'لم يؤكد الفرن البيانات بعد.', charity: 'في انتظار رد الجمعية.', volunteer: 'في انتظار متطوع يأخذها.', dispatcher: 'ينظر فيه المنسّق بعد ذلك.' }, state: 'اكتب البيانات بنفسك', stateHint: 'بعد مكالمة مثلًا. وتلزم بعدها موافقة زميل.', withdraw: 'اسحب العرض', withdrawSure: 'هل تسحبه؟ لا يمكن التراجع.', yes: 'اسحب', keep: 'اتركه',
  colleague: 'أنت من كتب البيانات أو حسم شكًا في هذا العرض، لذلك يوافق عليه زميل.', release: 'اترك الرحلة لغيرك', codeTell: 'اقرأ هذا الرمز للمتطوع بعد أن يستلم الطعام.', changed: 'تغيّر هذا العرض وأنت تكتب.', show: 'اعرض النسخة الجديدة', settled: 'لا شيء مطلوب منك الآن.', travelling: 'الطعام مع المتطوع وهو في الطريق.', notHere: 'هذا العرض لم يعد في قائمتك.',
  totals: 'آخر ١٤ يومًا', day: 'اليوم', offers: 'العروض', received: 'تم استلامها', stopped: 'منعتها القواعد', turned: 'رُفضت أو انتهت', open: 'ما زالت مفتوحة', download: 'نزّل ملفًا للجداول', downloadHint: 'صف لكل صنف، وبدون أسماء.', readOnly: 'يمكنك الاطلاع على كل شيء هنا، أما القرار فللمنسّقين.', reader: { offline: 'يقرأ الرسائل قارئ كلمات دون اتصال، وليس نموذج ذكاء اصطناعي.', live: 'يقرأ الرسائل نموذج ذكاء اصطناعي، ودوره كتابة المسودة فقط.' }, staged: 'قواعد تجريبية وليست نصيحة لسلامة الغذاء.',
};
export const WORDS: Record<Lang, Words> = { en, ar };
