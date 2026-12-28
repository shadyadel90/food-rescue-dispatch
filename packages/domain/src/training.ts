import type { Lang } from './reasons.ts';

/**
 * What a volunteer reads before they carry food. Demo training: no food-safety expert has approved it.
 * It says only what the rules and the screens of this app already do, and names no limit, because each country has its own.
 * A changed card or question needs a new version, and then everybody is shown it again.
 */
export type Both = Record<Lang, string>;
export const CARD_IDS = ['code', 'warmth', 'road', 'spoiled', 'wrong'] as const;
export type CardId = (typeof CARD_IDS)[number];
export interface TrainingCard { id: CardId; title: Both; text: Both; question: Both; options: readonly Both[] }
export interface Training { version: string; notice: Both; cards: readonly TrainingCard[] }

export const TRAINING: Training = {
  version: '2026.12.1',
  notice: {
    en: 'This is demo training. No food-safety expert has approved it, and passing it is not a food-safety certificate.',
    ar: 'هذا تدريب تجريبي. لم يعتمده أي خبير في سلامة الغذاء، واجتيازه ليس شهادة في سلامة الغذاء.',
  },
  cards: [
    {
      id: 'code', title: { en: 'The code at the door', ar: 'الرمز عند الباب' },
      text: {
        en: 'At the source you count the food first. Once it is in your hands, the person there reads you a code of four digits from their own screen, and you type it in. Do not ask for the code earlier, and do not guess it. After five wrong codes the pickup is locked, and a dispatcher has to look at it.',
        ar: 'عند المصدر تعدّ الطعام أولًا. وبعد أن يصبح في يدك يقرأ لك الشخص هناك رمزًا من أربعة أرقام من شاشته، وتكتبه أنت. لا تطلب الرمز قبل ذلك ولا تخمّنه. بعد خمسة رموز خاطئة يُقفل الاستلام، وينظر فيه المنسّق.',
      },
      question: { en: 'When do you ask for the code?', ar: 'متى تطلب الرمز؟' },
      options: [{ en: 'On the phone, before I set off', ar: 'في الهاتف قبل أن أتحرك' }, { en: 'When I have counted the food and it is in my hands', ar: 'بعد أن أعدّ الطعام ويصبح في يدي' }, { en: 'After I have delivered the food', ar: 'بعد أن أسلّم الطعام' }],
    },
    {
      id: 'warmth', title: { en: 'Hot food hot, cold food cold', ar: 'الساخن ساخن والبارد بارد' },
      text: {
        en: 'Food that spoils has been kept cold, frozen or hot, and the source has measured it. The right temperature depends on the food and the country, and the app checks it, so there is no number to learn here. If food that should be cold feels warm, or hot food has gone cold, do not take it. Tell the dispatcher.',
        ar: 'الطعام الذي يفسد يُحفظ باردًا أو مجمدًا أو ساخنًا، والمصدر هو من يقيس حرارته. الحرارة المناسبة تختلف حسب الطعام والبلد، والتطبيق هو من يراجعها، فلا يوجد رقم تحفظه هنا. إذا وجدت طعامًا يُفترض أن يكون باردًا وهو دافئ، أو طعامًا ساخنًا وقد برد، فلا تأخذه وأبلغ المنسّق.',
      },
      question: { en: 'Food that should be cold feels warm at the pickup. What do you do?', ar: 'عند الاستلام وجدت طعامًا يُفترض أن يكون باردًا وهو دافئ. ماذا تفعل؟' },
      options: [{ en: 'I leave it there and tell the dispatcher', ar: 'أتركه وأبلغ المنسّق' }, { en: 'I take it and drive faster', ar: 'آخذه وأسرع في الطريق' }, { en: 'I take it and put it in a fridge later', ar: 'آخذه وأضعه في ثلاجة بعد ذلك' }],
    },
    {
      id: 'road', title: { en: 'Time on the road', ar: 'الوقت في الطريق' },
      text: {
        en: 'Nobody can check a fridge on a bicycle, so your trip counts as time out of the fridge or off the heat. Go straight from the source to the destination, with no stops for other things. If you cannot go now, give the run back before you pick up the food. If something holds you up on the way, tell the dispatcher at once.',
        ar: 'لا أحد يستطيع مراجعة ثلاجة على دراجة، لذلك تُحسب رحلتك وقتًا خارج التبريد أو التسخين. اذهب من المصدر إلى الوجهة مباشرة، ولا تتوقف لأمر آخر. إذا لم تستطع الذهاب الآن فاترك الرحلة لغيرك قبل أن تستلم الطعام. وإذا عطّلك شيء في الطريق فأبلغ المنسّق فورًا.',
      },
      question: { en: 'You have the food and want to do some shopping first. Is that all right?', ar: 'الطعام معك وتريد أن تشتري شيئًا أولًا. هل هذا مقبول؟' },
      options: [{ en: 'Yes, if the shop is on the way', ar: 'نعم، إذا كان المحل في الطريق' }, { en: 'Yes, if the food is well wrapped', ar: 'نعم، إذا كان الطعام مغلّفًا جيدًا' }, { en: 'No, the whole trip counts. I go straight there', ar: 'لا، الرحلة كلها محسوبة، فأذهب مباشرة' }],
    },
    {
      id: 'spoiled', title: { en: 'Torn or spoiled food', ar: 'طعام ممزق الغلاف أو فاسد' },
      text: {
        en: 'At the door the app asks whether any packaging is torn, and whether you see mould, damp, a bad smell, pests or damage. Answer what you see, also when the person there is in a hurry. The rules then stop that food. Nobody can wave it through, and you are not blamed for saying it.',
        ar: 'عند الباب يسألك التطبيق هل يوجد غلاف ممزق، وهل ترى عفنًا أو رطوبة أو رائحة سيئة أو حشرات أو تلفًا. أجب بما تراه حتى لو كان الشخص هناك مستعجلًا. عندها توقف القواعد هذا الطعام، ولا يستطيع أحد تمريره، ولا لوم عليك لأنك قلت ذلك.',
      },
      question: { en: 'One of ten boxes smells bad. What do you do?', ar: 'علبة واحدة من عشر رائحتها سيئة. ماذا تفعل؟' },
      options: [{ en: 'I hide it at the bottom and say nothing', ar: 'أضعها في الأسفل ولا أقول شيئًا' }, { en: 'I say in the app what I found', ar: 'أكتب في التطبيق ما وجدته' }, { en: 'I taste it to be sure', ar: 'أتذوقها لأتأكد' }],
    },
    {
      id: 'wrong', title: { en: 'When something is wrong', ar: 'عندما يحدث خطأ' },
      text: {
        en: 'Food goes only to the place that the app names. If nobody opens there, keep the food with you and tell the dispatcher. Never leave it at the door: the rules stop food that was left unattended. Never hand it out on the way either. When you are not sure, stop and ask.',
        ar: 'يذهب الطعام فقط إلى المكان المكتوب في التطبيق. إذا لم يفتح لك أحد فأبقِ الطعام معك وأبلغ المنسّق. لا تتركه عند الباب، فالقواعد توقف الطعام الذي تُرك دون مراقبة. ولا توزّعه في الطريق. وإذا لم تكن متأكدًا فتوقف واسأل.',
      },
      question: { en: 'Nobody opens at the destination. What do you do?', ar: 'لم يفتح لك أحد في الوجهة. ماذا تفعل؟' },
      options: [{ en: 'I keep the food with me and tell the dispatcher', ar: 'أبقي الطعام معي وأبلغ المنسّق' }, { en: 'I leave it at the door', ar: 'أتركه عند الباب' }, { en: 'I give it to people in the street', ar: 'أعطيه لمن في الشارع' }],
    },
  ],
};
/** Kept apart from the cards, because the cards go to the browser and this does not. */
const RIGHT: Readonly<Record<CardId, number>> = { code: 1, warmth: 0, road: 2, spoiled: 1, wrong: 0 };
/** The cards to read again. An answer that is missing counts as wrong. */
export const cardsToRepeat = (answers: Readonly<Partial<Record<CardId, number>>>): CardId[] => CARD_IDS.filter((id) => answers[id] !== RIGHT[id]);
