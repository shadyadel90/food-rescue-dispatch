import type { Lang } from '@frd/domain';

export interface PushWords { title: string; ask: string; on: string; off: string; yes: string; no: string; cannot: string; iphone: string; blocked: string; failed: string }
export const PUSH: Record<Lang, PushWords> = {
  en: {
    title: 'Notes on this device', ask: 'This device can tell you when it is your turn, also while this page is closed. A note never holds a name, a place or a code.', yes: 'Tell me on this device',
    on: 'This device tells you when it is your turn. Signing out ends it.', no: 'Stop on this device', off: 'This device is not told any more.',
    cannot: 'This browser cannot show notes. What waits for you is always on this page.', iphone: 'On an iPhone or iPad, first add this site to the Home Screen. Open it from there, sign in, and come back to this page.',
    blocked: 'Notes from this site are blocked in this browser. You can allow them in its settings.', failed: 'That did not work. Try again in a while.',
  },
  ar: {
    title: 'التنبيهات على هذا الجهاز', ask: 'يمكن لهذا الجهاز أن ينبّهك عندما يأتي دورك، حتى والصفحة مغلقة. لا يحمل التنبيه اسمًا ولا مكانًا ولا رمزًا.', yes: 'نبّهني على هذا الجهاز',
    on: 'ينبّهك هذا الجهاز عندما يأتي دورك. يتوقف ذلك عند تسجيل الخروج.', no: 'أوقف التنبيه على هذا الجهاز', off: 'لن ينبّهك هذا الجهاز بعد الآن.',
    cannot: 'لا يستطيع هذا المتصفح عرض التنبيهات. ما ينتظرك موجود دائمًا في هذه الصفحة.', iphone: 'على iPhone أو iPad، أضف هذا الموقع إلى الشاشة الرئيسية أولًا. افتحه من هناك، وسجّل الدخول، ثم عد إلى هذه الصفحة.',
    blocked: 'تنبيهات هذا الموقع محظورة في هذا المتصفح. يمكنك السماح بها من إعداداته.', failed: 'لم ينجح ذلك. حاول مرة أخرى بعد قليل.',
  },
};
