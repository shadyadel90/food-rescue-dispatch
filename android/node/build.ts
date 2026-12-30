import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { CATALOG, FILLINGS, ITEM_CODES, KEPT_AS, KIND_OF, UNITS, factsNeeded, packForCountry, type ItemCode, type Lang } from '@frd/domain';
import { STRINGS } from '../../packages/ui/src/strings.ts';
import { ARRIVAL } from '../../packages/ui/src/arrival-words.ts';
import { CLOSING } from '../../apps/web/src/closing-words.ts';
import { INBOX } from '../../apps/web/src/inbox-words.ts';
import { PLACES } from '../../apps/web/src/place-words.ts';
import { PRACTICE } from '../../apps/web/src/practice-words.ts';
import { WORDS } from '../../apps/web/src/words.ts';
import { table } from '../../ios/words.ts';

/**
 * npm run android:assets   Writes what the Android app takes from the rest of the repository, into build folders that are not committed:
 * the words of both languages, the questions for each food, and the API for the sample. So no word and no rule is written twice.
 */
const dir = (path: string) => { const d = fileURLToPath(new URL(path, import.meta.url)); mkdirSync(d, { recursive: true }); return d; };
type Text = string | ((...x: string[]) => string) | { readonly [k: string]: Text };
/** Only the Android app has these. */
const ANDROID: Record<Lang, Record<string, Text>> = {
  en: { saveFailed: 'The offer could not be saved on this phone. Your text is still here.', noStore: 'This phone cannot store offers safely, so writing without a connection is off.', sample: 'Look around with sample data', samplePick: 'Who are you today?', sampleHint: 'Invented people and food. Nothing is sent anywhere, and it starts again when you close the app.', sampleSwitch: 'Be someone else', sampleSecond: 'Second dispatcher', sampleOn: 'Sample data', next: 'Next', notSure: 'Not sure', wait: 'Reading your message', waitHint: 'You check it before anything is sent on.', checkTitle: 'Is this right?', bakedAgo: 'When was it made?', change: 'Change', allGood: 'Every check passed.', allergensAsk: 'Which allergens are in it?', tempAsk: 'How warm is the food?', countAsk: 'How much is there?', itemAsk: 'What is it?', fillingsAsk: 'What is in it?', keptAsk: 'How is it kept?', outAsk: 'How many minutes was it out of the fridge or off the heat?', dateAsk: 'What does the date label say?', other: 'Another time', offerTab: 'Offers', closedTab: 'Closed', moreTab: 'More', delivered: 'Delivered', pickDate: 'Choose the date', hour: 'Hour', minute: 'Minute', named: { donor: '{1} has not confirmed the facts yet.', charity: 'Waiting for {1} to answer.', travelling: 'The volunteer has the food and is on the way to {1}.', arrived: 'The food is at {1}.', code: 'Code from {1}', arriveHint: 'Ask {1} for its code and type it here. That moment counts as the arrival.', stated: '{1} stated that the food arrived at {2}.', signed: '{1} signed at {2} and named no arrival time.' }, onTheWeb: 'This part is on the website. Open Stillwarm in a browser and use the same login.', noServer: 'This build has no server address yet. You can look around with the sample.' },
  ar: { saveFailed: 'لم يُحفظ العرض على هذا الهاتف. ما كتبته ما زال هنا.', noStore: 'لا يستطيع هذا الهاتف حفظ العروض بأمان، لذلك لا يمكن الكتابة دون اتصال.', sample: 'جرّب ببيانات وهمية', samplePick: 'من أنت اليوم؟', sampleHint: 'أشخاص وأطعمة من الخيال. لا يُرسَل شيء إلى أي مكان، وتبدأ التجربة من جديد عند إغلاق التطبيق.', sampleSwitch: 'جرّب دورًا آخر', sampleSecond: 'المنسّق الثاني', sampleOn: 'بيانات وهمية', next: 'التالي', notSure: 'لست متأكدًا', wait: 'نقرأ رسالتك', waitHint: 'ستراجعها قبل أن يُرسَل أي شيء.', checkTitle: 'هل هذا صحيح؟', bakedAgo: 'متى تم تحضيره؟', change: 'تغيير', allGood: 'اجتاز كل الفحوص.', allergensAsk: 'ما مسببات الحساسية فيه؟', tempAsk: 'كم درجة حرارة الطعام؟', countAsk: 'كم الكمية؟', itemAsk: 'ما هو؟', fillingsAsk: 'ما الحشوة؟', keptAsk: 'كيف تم حفظه؟', outAsk: 'كم دقيقة بقي خارج التبريد أو التسخين؟', dateAsk: 'ماذا كُتب على ملصق التاريخ؟', other: 'وقت آخر', offerTab: 'العروض', closedTab: 'المغلق', moreTab: 'المزيد', delivered: 'تم التسليم', pickDate: 'اختر التاريخ', hour: 'الساعة', minute: 'الدقيقة', named: { donor: 'في انتظار تأكيد البيانات من {1}.', charity: 'في انتظار الرد من {1}.', travelling: 'الطعام مع المتطوع في الطريق إلى {1}.', arrived: 'وصل الطعام إلى {1}.', code: 'الرمز من {1}', arriveHint: 'اطلب الرمز من {1} واكتبه هنا. هذه اللحظة هي وقت الوصول.', stated: 'وصل الطعام الساعة {2}، حسب ما ذُكر في {1}.', signed: 'تم التوقيع في {1} الساعة {2} دون ذكر وقت الوصول.' }, onTheWeb: 'هذا الجزء على الموقع. افتح Stillwarm في المتصفح بنفس اسم الدخول.', noServer: 'هذه النسخة ليس لها عنوان خادم بعد. يمكنك تجربة البيانات الوهمية.' },
};
/** One flat table: `arrival.at.code`. A text that takes values gets `{1}` in their place. */
function flat(out: Record<string, string>, key: string, v: Text): void {
  if (typeof v === 'string') out[key] = v;
  else if (typeof v === 'function') out[key] = v('{1}', '{2}');
  else for (const [k, x] of Object.entries(v)) flat(out, key ? `${key}.${k}` : k, x);
}
export function words(lang: Lang): Record<string, string> {
  const s = STRINGS[lang], out = { ...table(lang) };
  for (const k of ['celsius', 'readWhen', 'justNow', 'outHint', 'noneOfThese', 'reviewAsk', 'reviewOk', 'reviewNo', 'reviewSave', 'reviewAll', 'less'] as const) out[k] = s[k];
  out['oneMore'] = s.more; out['reviewLine'] = s.reviewLine('{1}'); out['askLeft'] = WORDS[lang].ask;
  for (const d of ['ALLOW', 'HOLD', 'BLOCK'] as const) out[`lineOut.${d}`] = s.lineOut[d];
  for (const k of KEPT_AS) out[`keptAs.${k}`] = CATALOG[lang].keptAs[k];
  const { overdue, end, sure, reasons, keep, ended } = CLOSING[lang], { notYet, answerBy, noPlace } = PLACES[lang], { here, told } = PRACTICE[lang];
  flat(out, '', { arrival: { ...ARRIVAL[lang] }, inbox: { ...INBOX[lang] }, closing: { overdue, end, sure, reasons, keep, ended }, places: { notYet, answerBy, noPlace }, practice: { here, told }, ...ANDROID[lang] });
  return out;
}
/** What the form asks for each food. The answers come from `factsNeeded`, and a test in Kotlin reads this same file. */
export function food() {
  const blank = { fillings: [], needsChilling: false }, needs = (code: ItemCode, l: object, cc: string) => factsNeeded({ itemCode: code, ...blank, ...l }, packForCountry(cc));
  const pack = packForCountry('GB');
  return {
    units: UNITS, fillings: FILLINGS, keptAs: KEPT_AS, kinds: KIND_OF, riskyFillings: pack.riskyFillings,
    items: Object.fromEntries(ITEM_CODES.map((c) => [c, needs(c, {}, 'GB')])),
    /** Bread that needs a fridge or has a risky filling is asked what prepared food is asked. */
    chilledBread: needs('loaf', { needsChilling: true }, 'GB'),
    allergens: Object.fromEntries(['EG', 'GB', 'DE', 'US'].map((cc) => [cc, packForCountry(cc).allergenScheme.codes])),
  };
}
export async function sample(minify = true): Promise<string> {
  const r = await build({ entryPoints: [fileURLToPath(new URL('./sample.ts', import.meta.url))], bundle: true, write: false, format: 'iife', platform: 'browser', target: 'chrome90', charset: 'utf8', minify, loader: { '.svg': 'text' } });
  return r.outputFiles[0]!.text;
}
if (import.meta.main) {
  const core = dir('../core/build/node/'), app = dir('../app/build/node/');
  writeFileSync(`${core}/words.json`, JSON.stringify({ en: words('en'), ar: words('ar') })); writeFileSync(`${core}/food.json`, JSON.stringify(food()));
  const js = await sample(); writeFileSync(`${app}/sample.js`, js); console.log(`Words, questions and the sample (${Math.round(js.length / 1024)} KB) are written`);
}
