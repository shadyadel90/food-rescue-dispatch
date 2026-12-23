import type { ReasonCode, RuleId, RuleResult } from './rules.ts';
import type { Allergen, Filling, ItemCode, Spoilage, Unit, WarningCode } from './types.ts';

/** Locale packs for text a person must read before acting. Add a language by adding a key to `CATALOG`. */
export type Lang = 'ar' | 'en';
type Params = Record<string, string | number>;
export interface Catalog {
  rule: Record<RuleId, string>;
  reason: Record<ReasonCode, (p: Params, c: Catalog, n: (x: number) => string) => string>;
  warning: Record<WarningCode, (p: Params, c: Catalog, n: (x: number) => string) => string>;
  item: Record<ItemCode, string>; unit: Record<Unit, string>; filling: Record<Filling, string>; allergen: Record<Allergen, string>; spoilage: Record<Spoilage, string>;
  field: Record<string, string>;
}
const look = (m: Record<string, string>, k: string | number | undefined) => m[String(k)] ?? String(k ?? '');

const en: Catalog = {
  rule: { R1: 'On the dry baked goods list', R2: 'No risky filling, no chilling needed', R3: 'Printed date', R4: 'Age at drop-off', R5: 'Facts complete and agreed', R6: 'No sign of spoilage', R7: 'Allergens known', R8: 'Never served, not home made', R9: 'Packaging and supervision', R10: 'Fits the pickup and receiving times', J1: 'Receiver is a nonprofit' },
  reason: {
    ok: () => 'Passed',
    item_not_allowed: (p, c) => `${look(c.item, p['item'])} is not on the dry baked goods list`,
    filling_not_allowed: (p, c) => `Contains ${look(c.filling, p['filling']).toLowerCase()}`,
    needs_chilling: () => 'Needs a fridge, which this service cannot check',
    date_passed: (p) => `The printed date, ${p['date']}, has passed`,
    date_quality_check: (p) => `Best before ${p['date']} has passed. A dispatcher must record a quality check`,
    date_quality_failed: () => 'Past its best before date and failed the quality check',
    date_unreadable: () => 'There is a date label, but nobody can read it',
    too_old: (p, _c, n) => `${n(Number(p['hours']))} hours old at drop-off. The limit is ${n(Number(p['limit']))}`,
    bake_time_future: () => 'The bake time is in the future',
    missing: (p, c) => `Missing: ${look(c.field, p['field']).toLowerCase()}`,
    quantity_not_positive: () => 'The quantity must be more than zero',
    open_warning: (p, c, n) => `Still open: ${(c.warning[p['warning'] as WarningCode] ?? (() => String(p['warning'])))({}, c, n)}`,
    not_confirmed: () => 'No person has confirmed these facts',
    no_lines: () => 'There is nothing to check',
    spoilage: (p, c) => `Reported: ${look(c.spoilage, p['spoilage']).toLowerCase()}`,
    allergens_unknown: () => 'Allergens are not known yet',
    allergens_still_unknown: () => 'The donor does not know the allergens',
    allergens_implausible: () => 'Baked goods listed without gluten or wheat. Check the allergens',
    already_served: () => 'Already served to customers',
    home_made: () => 'Made at home',
    packaging_damaged: () => 'The packaging is torn or open',
    left_unattended: () => 'It was left unattended',
    dropoff_too_late: () => 'The charity closes before it could arrive',
    pickup_too_late: () => 'The donor closes before pickup',
    receiver_hours_unknown: () => 'The charity’s closing time is not known',
    nonprofit_unknown: () => 'The receiver’s nonprofit status is not recorded',
  },
  warning: {
    quantity_conflict: (p, _c, n) => p['voice'] === undefined ? 'the message and the photo disagree on the quantity' : `The message says ${n(Number(p['voice']))}, the photo shows ${n(Number(p['photo']))}`,
    quantity_range: (p, _c, n) => p['min'] === undefined ? 'the quantity is a range' : `The quantity is a range, ${n(Number(p['min']))} to ${n(Number(p['max']))}`,
    unit_unclear: () => 'the unit is not clear',
    bake_time_ambiguous: () => 'the bake day is not clear',
    label_unreadable: () => 'the date label cannot be read',
    safety_fact_changed: () => 'the donor changed a safety fact that was read from the message or photo',
    possible_mould: () => 'a photo may show mould',
    possible_spoilage: () => 'a photo may show spoilage',
    low_confidence: () => 'a field was read with low confidence',
    unsupported_evidence: () => 'a field had no support in the message and was removed',
  },
  item: { fino_roll: 'Fino rolls', flatbread: 'Baladi bread', loaf: 'Loaves', bread_roll: 'Bread rolls', bagel: 'Bagels', plain_croissant: 'Croissants', biscuit: 'Biscuits', plain_pate: 'Savoury pastries', scone: 'Scones', cream_cake: 'Cream cake', filled_pastry: 'Filled pastry', cooked_meal: 'Cooked meal', other: 'Other item' },
  unit: { piece: 'pieces', box: 'boxes', bag: 'bags', tray: 'trays', kg: 'kg' },
  filling: { cream: 'Cream', custard: 'Custard', meat: 'Meat', cheese: 'Cheese', egg: 'Egg', other: 'Another filling' },
  allergen: { gluten_wheat: 'Wheat (gluten)', milk: 'Milk', egg: 'Egg', sesame: 'Sesame', nuts: 'Nuts', peanut: 'Peanut', soy: 'Soy', fish: 'Fish', crustaceans: 'Crustaceans', molluscs: 'Molluscs', celery: 'Celery', mustard: 'Mustard', lupin: 'Lupin', sulphites: 'Sulphites' },
  spoilage: { mould: 'Mould', damp: 'Damp', off_smell: 'Off smell', pests: 'Pests', damage: 'Damage' },
  field: { itemCode: 'Item', quantity: 'Quantity', unit: 'Unit', fillings: 'Filling', needsChilling: 'Whether it needs a fridge', bakedAt: 'Bake time', packaged: 'Whether it is wrapped', packagingDamaged: 'State of the packaging', leftUnattended: 'Whether it was supervised', servedBefore: 'Whether it was served', homeMade: 'Where it was made', spoilage: 'Spoilage check', allergens: 'Allergens', labelPhoto: 'A clear photo of the date label' },
};
const ar: Catalog = {
  rule: { R1: 'ضمن قائمة المخبوزات الجافة', R2: 'بدون حشو خطر أو حاجة لتبريد', R3: 'التاريخ المطبوع', R4: 'العمر وقت التسليم', R5: 'البيانات كاملة ومتفق عليها', R6: 'لا توجد علامات تلف', R7: 'مسببات الحساسية معروفة', R8: 'لم يُقدَّم من قبل وليس منزليًا', R9: 'التغليف والإشراف', R10: 'يناسب مواعيد الاستلام والتسليم', J1: 'الجهة المستلمة غير ربحية' },
  reason: {
    ok: () => 'اجتاز الفحص',
    item_not_allowed: (p, c) => `«${look(c.item, p['item'])}» خارج قائمة المخبوزات الجافة`,
    filling_not_allowed: (p, c) => `يحتوي على ${look(c.filling, p['filling'])}`,
    needs_chilling: () => 'يحتاج إلى ثلاجة، والخدمة لا تستطيع التحقق من ذلك',
    date_passed: (p) => `انتهى التاريخ المطبوع ${p['date']}`,
    date_quality_check: (p) => `مرّ تاريخ «يُفضَّل قبل» ${p['date']}، ويلزم أن يسجل المنسق فحص جودة`,
    date_quality_failed: () => 'مرّ تاريخ «يُفضَّل قبل» ولم يجتز فحص الجودة',
    date_unreadable: () => 'يوجد ملصق تاريخ لكنه غير مقروء',
    too_old: (p, _c, n) => `عمره ${n(Number(p['hours']))} ساعة وقت التسليم، والحد ${n(Number(p['limit']))}`,
    bake_time_future: () => 'وقت الخَبز في المستقبل',
    missing: (p, c) => `ناقص: ${look(c.field, p['field'])}`,
    quantity_not_positive: () => 'يجب أن تكون الكمية أكبر من صفر',
    open_warning: (p, c, n) => `لم يُحسم بعد: ${(c.warning[p['warning'] as WarningCode] ?? (() => String(p['warning'])))({}, c, n)}`,
    not_confirmed: () => 'لم يؤكد أي شخص هذه البيانات',
    no_lines: () => 'لا يوجد ما يُفحص',
    spoilage: (p, c) => `تم الإبلاغ عن: ${look(c.spoilage, p['spoilage'])}`,
    allergens_unknown: () => 'مسببات الحساسية غير معروفة حتى الآن',
    allergens_still_unknown: () => 'المتبرع لا يعرف مسببات الحساسية',
    allergens_implausible: () => 'مخبوزات مسجلة بدون قمح أو جلوتين، راجع مسببات الحساسية',
    already_served: () => 'سبق تقديمه للزبائن',
    home_made: () => 'مصنوع في المنزل',
    packaging_damaged: () => 'التغليف ممزق أو مفتوح',
    left_unattended: () => 'تُرك دون إشراف',
    dropoff_too_late: () => 'الجمعية تغلق قبل موعد الوصول',
    pickup_too_late: () => 'المتبرع يغلق قبل موعد الاستلام',
    receiver_hours_unknown: () => 'موعد إغلاق الجمعية غير معروف',
    nonprofit_unknown: () => 'لم يُسجَّل أن الجهة المستلمة غير ربحية',
  },
  warning: {
    quantity_conflict: (p, _c, n) => p['voice'] === undefined ? 'الكمية في الرسالة تختلف عن الصورة' : `الرسالة تقول ${n(Number(p['voice']))} والصورة تُظهر ${n(Number(p['photo']))}`,
    quantity_range: (p, _c, n) => p['min'] === undefined ? 'الكمية تقديرية' : `الكمية تقديرية، من ${n(Number(p['min']))} إلى ${n(Number(p['max']))}`,
    unit_unclear: () => 'الوحدة غير واضحة',
    bake_time_ambiguous: () => 'يوم الخَبز غير واضح',
    label_unreadable: () => 'ملصق التاريخ غير مقروء',
    safety_fact_changed: () => 'المتبرع غيّر معلومة سلامة ظهرت في الرسالة أو الصورة',
    possible_mould: () => 'قد يظهر عفن في إحدى الصور',
    possible_spoilage: () => 'قد يظهر تلف في إحدى الصور',
    low_confidence: () => 'قراءة غير مؤكدة لأحد الحقول',
    unsupported_evidence: () => 'حُذفت قيمة لا يوجد لها أصل في الرسالة',
  },
  item: { fino_roll: 'عيش فينو', flatbread: 'عيش بلدي', loaf: 'أرغفة توست', bread_roll: 'خبز صغير', bagel: 'بيجل', plain_croissant: 'كرواسون', biscuit: 'كحك وبسكويت', plain_pate: 'باتيه', scone: 'سكونز', cream_cake: 'جاتوه', filled_pastry: 'معجنات محشوة', cooked_meal: 'وجبة مطبوخة', other: 'صنف آخر' },
  unit: { piece: 'قطعة', box: 'علبة', bag: 'كيس', tray: 'صينية', kg: 'كجم' },
  filling: { cream: 'كريمة', custard: 'كاسترد', meat: 'لحوم', cheese: 'جبن', egg: 'بيض', other: 'حشو آخر' },
  allergen: { gluten_wheat: 'قمح (جلوتين)', milk: 'لبن', egg: 'بيض', sesame: 'سمسم', nuts: 'مكسرات', peanut: 'فول سوداني', soy: 'صويا', fish: 'سمك', crustaceans: 'قشريات', molluscs: 'رخويات', celery: 'كرفس', mustard: 'خردل', lupin: 'ترمس', sulphites: 'كبريتيت' },
  spoilage: { mould: 'عفن', damp: 'رطوبة', off_smell: 'رائحة غريبة', pests: 'حشرات', damage: 'ضرر ظاهر' },
  field: { itemCode: 'الصنف', quantity: 'الكمية', unit: 'الوحدة', fillings: 'الحشو', needsChilling: 'الحاجة إلى ثلاجة', bakedAt: 'وقت الخَبز', packaged: 'هل هو مغلف', packagingDamaged: 'حالة التغليف', leftUnattended: 'هل كان تحت إشراف', servedBefore: 'هل سبق تقديمه', homeMade: 'مكان التحضير', spoilage: 'فحص التلف', allergens: 'مسببات الحساسية', labelPhoto: 'صورة واضحة لملصق التاريخ' },
};
export const CATALOG: Record<Lang, Catalog> = { ar, en };
export const formatNumber = (lang: Lang) => { const f = new Intl.NumberFormat(lang === 'ar' ? 'ar-EG' : 'en-GB'); return (x: number) => f.format(x); };
export const formatDate = (isoDate: string, lang: Lang): string => new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${isoDate}T00:00:00Z`));
export function describeResult(r: Pick<RuleResult, 'reason' | 'params'>, lang: Lang): string {
  const params = typeof r.params['date'] === 'string' ? { ...r.params, date: formatDate(r.params['date'], lang) } : r.params;
  return CATALOG[lang].reason[r.reason](params, CATALOG[lang], formatNumber(lang));
}
export const describeWarning = (w: { code: WarningCode; params: Params }, lang: Lang): string => CATALOG[lang].warning[w.code](w.params, CATALOG[lang], formatNumber(lang));
