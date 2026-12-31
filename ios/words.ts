import { readFileSync, writeFileSync } from 'node:fs';
import { CATALOG, UNITS, type Lang } from '@frd/domain';
import { ADMIN } from '../apps/web/src/admin-words.ts';
import { CLOSING } from '../apps/web/src/closing-words.ts';
import { INBOX } from '../apps/web/src/inbox-words.ts';
import { PLACES } from '../apps/web/src/place-words.ts';
import { PRACTICE } from '../apps/web/src/practice-words.ts';
import { WORDS } from '../apps/web/src/words.ts';
import { ARRIVAL } from '../packages/ui/src/arrival-words.ts';
import { SITE } from '../packages/ui/src/site-strings.ts';
import { STRINGS } from '../packages/ui/src/strings.ts';

/** npm run ios:words   Writes the words of the iPhone app from the words of the web app. With --check it only compares. */
type Tree = string | ((...x: string[]) => string) | { [k: string]: Tree } | readonly unknown[];
const FILE = new URL('./FoodRescueKit/Sources/FoodRescueCore/Resources/words.json', import.meta.url);
const FEW: Record<Lang, Record<string, string>> = { en: {}, ar: { piece: 'قطع', box: 'علب', bag: 'أكياس', tray: 'صواني', kg: 'كجم' } };
/** Only the phones have these. The names of places come from the offer. */
const PHONE: Record<Lang, Record<string, string>> = {
  en: { done: 'Done', cancel: 'Cancel', settings: 'Settings', language: 'Language', server: 'Server address', serverHint: 'The address of your Stillwarm server', docketTab: 'Docket', refused: 'The server refused this. Open it, correct it and send it again.', remove: 'Remove', newOffer: 'New offer', saveFailed: 'The offer could not be saved on this iPhone. Your text is still here.', noStore: 'This iPhone cannot store offers safely, so writing without a connection is off.', baked: 'Baked', cancelled: 'Cancelled', noAnswer: 'Not answered', chooseCount: 'How many', items: 'Items', people: 'People', numbers: 'Numbers', 'named.donor': '{1} has not confirmed the facts yet.', 'named.charity': 'Waiting for {1} to answer.', 'named.travelling': 'The volunteer has the food and is on the way to {1}.', 'named.arrived': 'The food is at {1}.', 'named.code': 'Code from {1}', 'named.arriveHint': 'Ask {1} for its code and type it here. That moment counts as the arrival.', 'named.stated': '{1} stated that the food arrived at {2}.', 'named.signed': '{1} signed at {2} and named no arrival time.', onTheWeb: 'This part is on the website. Open Stillwarm in a browser and use the same login.' },
  ar: { done: 'تم', cancel: 'إلغاء', settings: 'الإعدادات', language: 'اللغة', server: 'عنوان الخادم', serverHint: 'عنوان خادم Stillwarm الخاص بكم', docketTab: 'البطاقة', refused: 'رفض الخادم هذا العرض. افتحه وصحّحه ثم أرسله من جديد.', remove: 'احذف', newOffer: 'عرض جديد', saveFailed: 'لم يُحفظ العرض على هذا الآيفون. ما كتبته ما زال هنا.', noStore: 'لا يستطيع هذا الآيفون حفظ العروض بأمان، لذلك لا يمكن الكتابة دون اتصال.', baked: 'مخبوز', cancelled: 'أُلغي', noAnswer: 'لم تتم الإجابة', chooseCount: 'العدد', items: 'الأصناف', people: 'الأشخاص', numbers: 'الأرقام', 'named.donor': 'في انتظار تأكيد البيانات من {1}.', 'named.charity': 'في انتظار الرد من {1}.', 'named.travelling': 'الطعام مع المتطوع في الطريق إلى {1}.', 'named.arrived': 'وصل الطعام إلى {1}.', 'named.code': 'الرمز من {1}', 'named.arriveHint': 'اطلب الرمز من {1} واكتبه هنا. هذه اللحظة هي وقت الوصول.', 'named.stated': 'وصل الطعام الساعة {2}، حسب ما ذُكر في {1}.', 'named.signed': 'تم التوقيع في {1} الساعة {2} دون ذكر وقت الوصول.', onTheWeb: 'هذا الجزء على الموقع. افتح Stillwarm في المتصفح بنفس اسم الدخول.' },
};
export function table(lang: Lang): Record<string, string> {
  const s = STRINGS[lang], w = WORDS[lang], c = CATALOG[lang], a = ADMIN[lang], out: Record<string, string> = {};
  const put = (key: string, v: Tree): void => {
    if (typeof v === 'string') { if (out[key] !== undefined && out[key] !== v) throw new Error(`Two texts for ${key}: "${out[key]}" and "${v}"`); out[key] = v; }
    else if (typeof v === 'function') out[key] = v(...['{1}', '{2}', '{3}'].slice(0, Math.max(1, v.length)));
    else if (v && !Array.isArray(v)) for (const [k, x] of Object.entries(v)) put(key ? `${key}.${k}` : k, x as Tree);
  };
  const { skip: _a, name, who, legend, readback, right, stillNeed, confirm, notKnown, plain, today, yesterday, noLabel, unreadable, dontKnow, yes, no, ask, decision, decided, explain, passed, ruleName, changeFacts, whatNext, mouldAsk, mouldYes, mouldNo, changedAsk, changedOk, genericResolve, quality, qualityOk, qualityBad, approve, approveHint, accept, acceptPart, decline, accepting, travels, claim, distance, pickup, dropoff, closes, code, count, torn, doorSpoil, handover, wrong, locked, reissue, received, refused, receiptAsk, answerBoth, carried, noCount, less, more: oneMore, celsius, readWhen, justNow, outHint, noneOfThese, reviewAsk, reviewOk, reviewNo, reviewSave, reviewAll, done, errors, docket, history, events, label, labelKind, labelDay, line, flagged, flaggedNote } = s;
  put('', { name, who, legend, readback, right, stillNeed, confirm, notKnown, plain, today, yesterday, noLabel, unreadable, dontKnow, yes, no, ask, decision, decided, explain, passed, ruleName, changeFacts, whatNext, mouldAsk, mouldYes, mouldNo, changedAsk, changedOk, genericResolve, quality, qualityOk, qualityBad, approve, approveHint, accept, acceptPart, decline, accepting, travels, claim, distance, pickup, dropoff, closes, code, count, torn, doorSpoil, handover, wrong, locked, reissue, received, refuse: refused, receiptAsk, answerBoth, carried, noCount, less, oneMore, celsius, readWhen, justNow, outHint, noneOfThese, reviewAsk, reviewOk, reviewNo, reviewSave, reviewAll, reviewLine: s.reviewLine, bakedDay: s.bakedDay, bakedTime: s.bakedTime, over: done, errors, docket, history, events, label, labelKind, labelDay, flagged, flaggedNote, line, dates: s.rules.dates, status: SITE[lang].desk.status, codeLocked: SITE[lang].desk.locked, codeWord: SITE[lang].codeWord, next: SITE[lang].next, previous: SITE[lang].previous, everyDetail: SITE[lang].all, askNo: SITE[lang].askNo, kind: SITE[lang].kind, tab: { home: s.views.home, give: s.views.run } } as unknown as Tree);
  // Some short names mean something else in the web app, so they get a name of their own here.
  const { ask: askLeft, received: totalsReceived, yes: _b, colleague: _c, ...rest } = w; put('', { ...rest, askLeft, totalsReceived, needsColleague: w.colleague } as unknown as Tree);
  const { overdue, end, sure, reasons, keep, ended } = CLOSING[lang], { notYet, answerBy, noPlace } = PLACES[lang], { here, told } = PRACTICE[lang];
  put('arrival', ARRIVAL[lang] as unknown as Tree); put('inbox', INBOX[lang] as unknown as Tree); put('closing', { overdue, end, sure, reasons, keep, ended }); put('places', { notYet, answerBy, noPlace }); put('practice', { here, told });
  put('events', CLOSING[lang].events); // a run that a dispatcher ended in the web app shows in the phone's history too
  put('admin', a as unknown as Tree); put('rule', c.rule); put('item', c.item); put('unit', c.unit); put('keptAs', c.keptAs); put('filling', c.filling); put('allergen', c.allergen); put('field', c.field);
  for (const u of UNITS) { out[`unitOne.${u}`] = u; out[`unitFew.${u}`] = FEW[lang][u] ?? c.unit[u]; }
  put('', PHONE[lang]);
  return Object.fromEntries(Object.entries(out).sort(([x], [y]) => (x < y ? -1 : 1)));
}
export const wordsFile = (): string => `${JSON.stringify({ ar: table('ar'), en: table('en') }, null, 1)}\n`;
if (import.meta.main) {
  if (process.argv.includes('--check')) { if (readFileSync(FILE, 'utf8') !== wordsFile()) { console.error('The words of the iPhone app are out of date. Run npm run ios:words.'); process.exit(1); } }
  else { writeFileSync(FILE, wordsFile()); console.log(`${Object.keys(table('en')).length} texts in each language`); }
}
