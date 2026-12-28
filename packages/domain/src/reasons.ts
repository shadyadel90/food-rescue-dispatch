import type { ReasonCode, RuleId, RuleResult } from './rules.ts';
import type { Allergen, Filling, ItemCode, KeptAs, Spoilage, Unit, WarningCode } from './types.ts';

/** Locale packs for text a person must read before acting. Add a language by adding a key to `CATALOG`. */
export type Lang = 'ar' | 'en';
type Params = Record<string, string | number>;
export interface Catalog {
  rule: Record<RuleId, string>;
  reason: Record<ReasonCode, (p: Params, c: Catalog, n: (x: number) => string) => string>;
  warning: Record<WarningCode, (p: Params, c: Catalog, n: (x: number) => string) => string>;
  item: Record<ItemCode, string>; unit: Record<Unit, string>; filling: Record<Filling, string>; allergen: Record<Allergen, string>; spoilage: Record<Spoilage, string>;
  field: Record<string, string>; keptAs: Record<KeptAs, string>;
}
const look = (m: Record<string, string>, k: string | number | undefined) => m[String(k)] ?? String(k ?? '');

const en: Catalog = {
  rule: { R1: 'Cleared by an official rule or a review', R2: 'Temperature and time out', R3: 'Printed date', R4: 'Age at drop-off', R5: 'Facts complete and agreed', R6: 'No sign of spoilage', R7: 'Allergens known', R8: 'Never served, not home made', R9: 'Packaging and supervision', R10: 'Fits the pickup and receiving times', J1: 'Receiver is a nonprofit' },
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
    too_warm: (p, _c, n) => `${n(Number(p['temp']))}°C is too warm. The limit is ${n(Number(p['limit']))}°C`,
    too_cool: (p, _c, n) => `${n(Number(p['temp']))}°C is too cool for hot food. It needs ${n(Number(p['limit']))}°C or more`,
    out_too_long: (p, _c, n) => `${n(Number(p['minutes']))} minutes out of the fridge or off the heat, with the drive. The limit is ${n(Number(p['limit']))}`,
    not_kept_safe: () => 'This food has to be kept cold, frozen or hot',
    temp_time_future: () => 'The time of the temperature reading is in the future',
    temp_reading_old: () => 'The temperature was read before the day of this offer. Read it again',
    review_no_rule: (p, c) => `${look(c.item, p['item'])}: no official rule was found for this country. A dispatcher must review it`,
    review_trip: (p, c) => `${look(c.item, p['item'])}: the official rule gives no time for the trip. A dispatcher must review it`,
    review_advice: (p, c) => `${look(c.item, p['item'])}: official advice is not to donate it hot. A dispatcher must review it`,
    review_approval: (p, c) => `${look(c.item, p['item'])}: the donor may need approval from the council. A dispatcher must review it`,
    review_no_date: () => 'It has no date label. A dispatcher must review it',
    review_not_sealed: () => 'It is not in its sealed packaging. A dispatcher must review it',
    review_failed: () => 'A dispatcher reviewed it and said no',
    no_destination: () => 'No place that takes this food is open when it would arrive. A dispatcher can pick one',
    dropoff_too_early: () => 'The charity is not open yet when it would arrive',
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
  item: { fino_roll: 'Fino rolls', flatbread: 'Baladi bread', loaf: 'Loaves', bread_roll: 'Bread rolls', bagel: 'Bagels', plain_croissant: 'Croissants', biscuit: 'Biscuits', plain_pate: 'Savoury pastries', scone: 'Scones', cream_cake: 'Cream cake', filled_pastry: 'Filled pastry', cooked_meal: 'Cooked meal', sandwich: 'Sandwiches', cut_produce: 'Cut fruit, vegetables or salad', fruit: 'Whole fruit', vegetables: 'Whole vegetables', milk: 'Milk', dairy: 'Cheese and yoghurt', eggs: 'Eggs', raw_meat: 'Raw meat', raw_poultry: 'Raw poultry', minced_meat: 'Minced meat', raw_fish: 'Raw fish', packaged_food: 'Tins and dry packaged food', drinks: 'Sealed drinks', frozen_food: 'Frozen food', other: 'Other item' },
  unit: { piece: 'pieces', box: 'boxes', bag: 'bags', tray: 'trays', kg: 'kg' },
  filling: { cream: 'Cream', custard: 'Custard', meat: 'Meat', cheese: 'Cheese', egg: 'Egg', other: 'Another filling' },
  allergen: { gluten_wheat: 'Wheat (gluten)', milk: 'Milk', egg: 'Egg', sesame: 'Sesame', nuts: 'Nuts', peanut: 'Peanut', soy: 'Soy', fish: 'Fish', crustaceans: 'Crustaceans', molluscs: 'Molluscs', celery: 'Celery', mustard: 'Mustard', lupin: 'Lupin', sulphites: 'Sulphites' },
  keptAs: { room: 'At room temperature', chilled: 'In a fridge', frozen: 'In a freezer', hot: 'Kept hot' },
  spoilage: { mould: 'Mould', damp: 'Damp', off_smell: 'Off smell', pests: 'Pests', damage: 'Damage' },
  field: { itemCode: 'Item', quantity: 'Quantity', unit: 'Unit', fillings: 'Filling', needsChilling: 'Whether it needs a fridge', bakedAt: 'Time it was made', keptAs: 'How it is kept', tempC: 'Temperature of the food', tempAt: 'Time of the temperature reading', minutesOut: 'Minutes out of the fridge or off the heat', review: 'Dispatcher’s review', packaged: 'Whether it is wrapped', packagingDamaged: 'State of the packaging', leftUnattended: 'Whether it was supervised', servedBefore: 'Whether it was served', homeMade: 'Where it was made', spoilage: 'Spoilage check', allergens: 'Allergens', labelPhoto: 'A clear photo of the date label' },
};
const ar: Catalog = {
  rule: { R1: 'تسمح به قاعدة رسمية أو مراجعة', R2: 'الحرارة والوقت خارج الحفظ', R3: 'التاريخ المطبوع', R4: 'العمر وقت التسليم', R5: 'البيانات كاملة ومتفق عليها', R6: 'لا توجد علامات تلف', R7: 'مسببات الحساسية معروفة', R8: 'لم يُقدَّم من قبل وليس منزليًا', R9: 'التغليف والإشراف', R10: 'يناسب مواعيد الاستلام والتسليم', J1: 'الجهة المستلمة غير ربحية' },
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
    too_warm: (p, _c, n) => `حرارته ${n(Number(p['temp']))}°م وهي أعلى من الحد ${n(Number(p['limit']))}°م`,
    too_cool: (p, _c, n) => `حرارته ${n(Number(p['temp']))}°م، والطعام الساخن يحتاج إلى ${n(Number(p['limit']))}°م أو أكثر`,
    out_too_long: (p, _c, n) => `خارج التبريد أو التسخين ${n(Number(p['minutes']))} دقيقة مع الطريق، والحد ${n(Number(p['limit']))}`,
    not_kept_safe: () => 'هذا الطعام يجب أن يُحفظ مبردًا أو مجمدًا أو ساخنًا',
    temp_time_future: () => 'وقت قياس الحرارة في المستقبل',
    temp_reading_old: () => 'قيست الحرارة قبل يوم هذا العرض، ويلزم قياسها من جديد',
    review_no_rule: (p, c) => `«${look(c.item, p['item'])}»: لم نجد قاعدة رسمية له في هذا البلد، ويلزم أن يراجعه المنسق`,
    review_trip: (p, c) => `«${look(c.item, p['item'])}»: القاعدة الرسمية لا تحدد وقتًا للطريق، ويلزم أن يراجعه المنسق`,
    review_advice: (p, c) => `«${look(c.item, p['item'])}»: الجهة الرسمية لا تنصح بالتبرع به ساخنًا، ويلزم أن يراجعه المنسق`,
    review_approval: (p, c) => `«${look(c.item, p['item'])}»: قد يحتاج المتبرع إلى موافقة المجلس المحلي، ويلزم أن يراجعه المنسق`,
    review_no_date: () => 'لا يوجد عليه تاريخ، ويلزم أن يراجعه المنسق',
    review_not_sealed: () => 'ليس في عبوته المغلقة، ويلزم أن يراجعه المنسق',
    review_failed: () => 'راجعه المنسق ورفضه',
    no_destination: () => 'لا يوجد مكان يقبل هذا الطعام ويكون مفتوحًا عند وصوله، ويستطيع المنسق أن يختار مكانًا',
    dropoff_too_early: () => 'الجمعية لا تكون قد فتحت بعد عند الوصول',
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
  item: { fino_roll: 'عيش فينو', flatbread: 'عيش بلدي', loaf: 'أرغفة توست', bread_roll: 'خبز صغير', bagel: 'بيجل', plain_croissant: 'كرواسون', biscuit: 'كحك وبسكويت', plain_pate: 'باتيه', scone: 'سكونز', cream_cake: 'جاتوه', filled_pastry: 'معجنات محشوة', cooked_meal: 'وجبة مطبوخة', sandwich: 'سندوتشات', cut_produce: 'فاكهة أو خضار مقطع أو سلطة', fruit: 'فاكهة كاملة', vegetables: 'خضار كامل', milk: 'لبن', dairy: 'جبن وزبادي', eggs: 'بيض', raw_meat: 'لحم نيء', raw_poultry: 'دواجن نيئة', minced_meat: 'لحم مفروم', raw_fish: 'سمك نيء', packaged_food: 'معلبات وأغذية جافة معبأة', drinks: 'مشروبات مغلقة', frozen_food: 'أغذية مجمدة', other: 'صنف آخر' },
  unit: { piece: 'قطعة', box: 'علبة', bag: 'كيس', tray: 'صينية', kg: 'كجم' },
  filling: { cream: 'كريمة', custard: 'كاسترد', meat: 'لحوم', cheese: 'جبن', egg: 'بيض', other: 'حشو آخر' },
  allergen: { gluten_wheat: 'قمح (جلوتين)', milk: 'لبن', egg: 'بيض', sesame: 'سمسم', nuts: 'مكسرات', peanut: 'فول سوداني', soy: 'صويا', fish: 'سمك', crustaceans: 'قشريات', molluscs: 'رخويات', celery: 'كرفس', mustard: 'خردل', lupin: 'ترمس', sulphites: 'كبريتيت' },
  keptAs: { room: 'في حرارة الغرفة', chilled: 'في الثلاجة', frozen: 'في المجمد', hot: 'محفوظ ساخنًا' },
  spoilage: { mould: 'عفن', damp: 'رطوبة', off_smell: 'رائحة غريبة', pests: 'حشرات', damage: 'ضرر ظاهر' },
  field: { itemCode: 'الصنف', quantity: 'الكمية', unit: 'الوحدة', fillings: 'الحشو', needsChilling: 'الحاجة إلى ثلاجة', bakedAt: 'وقت التحضير', keptAs: 'طريقة الحفظ', tempC: 'درجة حرارة الطعام', tempAt: 'وقت قياس الحرارة', minutesOut: 'الدقائق خارج التبريد أو التسخين', review: 'مراجعة المنسق', packaged: 'هل هو مغلف', packagingDamaged: 'حالة التغليف', leftUnattended: 'هل كان تحت إشراف', servedBefore: 'هل سبق تقديمه', homeMade: 'مكان التحضير', spoilage: 'فحص التلف', allergens: 'مسببات الحساسية', labelPhoto: 'صورة واضحة لملصق التاريخ' },
};
export const CATALOG: Record<Lang, Catalog> = { ar, en };
export const formatNumber = (lang: Lang) => { const f = new Intl.NumberFormat(lang === 'ar' ? 'ar-EG' : 'en-GB'); return (x: number) => f.format(x); };
export const formatDate = (isoDate: string, lang: Lang): string => new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${isoDate}T00:00:00Z`));
export function describeResult(r: Pick<RuleResult, 'reason' | 'params'>, lang: Lang): string {
  const params = typeof r.params['date'] === 'string' ? { ...r.params, date: formatDate(r.params['date'], lang) } : r.params;
  return CATALOG[lang].reason[r.reason](params, CATALOG[lang], formatNumber(lang));
}
export const describeWarning = (w: { code: WarningCode; params: Params }, lang: Lang): string => CATALOG[lang].warning[w.code](w.params, CATALOG[lang], formatNumber(lang));
