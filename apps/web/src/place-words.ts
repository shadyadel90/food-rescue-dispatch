import type { Lang, Misfit, PlaceType } from '@frd/domain';

/** Words for an area with several sources and destinations. */
export interface PlaceWords {
  types: Record<PlaceType, string>; misfit: Record<Misfit, string>;
  goesTo: string; notYet: string; proposed: string; picked: string; another: string; choose: string; fits: string; now: string; saidNo: (names: string) => string; noAnswer: (names: string) => string; answerBy: (time: string) => string; noPlace: string;
  served: string; servedHint: string; servedSave: string; servedIs: (n: string) => string;
  add: string; side: string; sides: Record<'donor' | 'receiver', string>; type: string; accepts: string; acceptsHint: string; opens: string; opensHint: string; everything: string; open: string; close: string; closeSure: string; keep: string; closed: string; isOpen: string; belongs: string; belongsHint: string; onlyOne: string;
}
export const PLACES: Record<Lang, PlaceWords> = {
  en: {
    types: { restaurant: 'Restaurant', bakery: 'Bakery', shop: 'Shop', hotel: 'Hotel', caterer: 'Caterer', event_kitchen: 'Event kitchen', other: 'Another kind of place', charity: 'Charity', community_kitchen: 'Community kitchen', public_fridge: 'Public fridge', distributor: 'Distributor' },
    misfit: { said_no: 'It said no', no_answer: 'It did not answer', not_open: 'Not open when the food would arrive', not_accepted: 'It does not list this food', nonprofit_unknown: 'Not recorded as a nonprofit' },
    goesTo: 'Where it goes', notYet: 'Not chosen yet', proposed: 'The nearest place that takes this food and is open when it arrives.', picked: 'A dispatcher picked this place.', another: 'Pick another place', choose: 'Choose a place', fits: 'Takes this food and is open', now: 'Chosen now',
    saidNo: (x) => `Said no: ${x}`, noAnswer: (x) => `Did not answer: ${x}`, answerBy: (t) => `Please answer before ${t}. After that the food is offered to the next place.`, noPlace: 'Your account has no place yet, so no offers show here. Ask an admin to choose it.',
    served: 'How many people were served?', servedHint: 'Only a number. Never write a name or an address.', servedSave: 'Save the number', servedIs: (n) => `People served: ${n}`,
    add: 'Add a place', side: 'What does it do?', sides: { donor: 'It gives food', receiver: 'It takes food' }, type: 'Kind of place', accepts: 'Food it takes', acceptsHint: 'Leave all of them empty if it takes everything.', opens: 'Opens at', opensHint: 'Leave it empty if it is open from the start of the day.', everything: 'Every kind of food',
    open: 'Open the place again', close: 'Close the place', closeSure: 'Close it? It gets no new food. A run that is already on its way goes on.', keep: 'Leave it open', closed: 'closed', isOpen: 'open', belongs: 'Place', belongsHint: 'For a donor or a charity person. They see only the offers of this place.', onlyOne: 'The only one there is',
  },
  ar: {
    types: { restaurant: 'مطعم', bakery: 'مخبز', shop: 'محل', hotel: 'فندق', caterer: 'متعهد حفلات', event_kitchen: 'مطبخ مناسبات', other: 'مكان من نوع آخر', charity: 'جمعية', community_kitchen: 'مطبخ مجتمعي', public_fridge: 'ثلاجة عامة', distributor: 'موزّع' },
    misfit: { said_no: 'اعتذر عن هذا العرض', no_answer: 'لم يرد', not_open: 'لا يكون مفتوحًا عند وصول الطعام', not_accepted: 'هذا الطعام ليس في قائمته', nonprofit_unknown: 'غير مسجل كجهة غير ربحية' },
    goesTo: 'إلى أين يذهب', notYet: 'لم يُحدَّد بعد', proposed: 'أقرب مكان يقبل هذا الطعام ويكون مفتوحًا عند وصوله.', picked: 'اختار المنسّق هذا المكان.', another: 'اختر مكانًا آخر', choose: 'اختر مكانًا', fits: 'يقبل هذا الطعام ويكون مفتوحًا', now: 'المختار الآن',
    saidNo: (x) => `اعتذر: ${x}`, noAnswer: (x) => `لم يرد: ${x}`, answerBy: (t) => `نرجو الرد قبل الساعة ${t}، وبعدها يُعرض الطعام على المكان التالي.`, noPlace: 'حسابك غير مرتبط بمكان بعد، لذلك لا تظهر هنا أي عروض. اطلب من المشرف أن يحدده.',
    served: 'كم شخصًا وصل إليه الطعام؟', servedHint: 'اكتب رقمًا فقط، ولا تكتب أي اسم أو عنوان.', servedSave: 'احفظ العدد', servedIs: (n) => `عدد من وصل إليهم الطعام: ${n}`,
    add: 'أضف مكانًا', side: 'ماذا يفعل؟', sides: { donor: 'يقدّم طعامًا', receiver: 'يستلم طعامًا' }, type: 'نوع المكان', accepts: 'الأطعمة التي يقبلها', acceptsHint: 'اتركها كلها فارغة إذا كان يقبل كل شيء.', opens: 'يفتح الساعة', opensHint: 'اتركه فارغًا إذا كان مفتوحًا من أول اليوم.', everything: 'كل أنواع الطعام',
    open: 'افتح المكان من جديد', close: 'أغلق المكان', closeSure: 'هل تغلقه؟ لن يصل إليه طعام جديد، وتكمل الرحلة التي بدأت بالفعل.', keep: 'اتركه مفتوحًا', closed: 'مغلق', isOpen: 'مفتوح', belongs: 'المكان', belongsHint: 'للمتبرع أو لمن يعمل في الجمعية. يرى عروض هذا المكان فقط.', onlyOne: 'المكان الوحيد الموجود',
  },
};
