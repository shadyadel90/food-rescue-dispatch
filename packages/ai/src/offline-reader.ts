import { foodType, toCelsius, type Allergen, type ExtractedLine, type Extraction, type Field, type Filling, type ItemCode, type Storage, type Unit } from '@frd/domain';
import { scanForInstructions } from './injection.ts';
import { normalize } from './text.ts';
import type { ExtractionInput } from './types.ts';

/*
 * A keyword reader that stands in for a model when there is no API key. It is not AI and it is not a speech system.
 * It knows a small list of Egyptian Arabic and English words. Its results say nothing about how a real model would do.
 */
const UNITS_AR: Record<string, number> = { واحد: 1, واحده: 1, اتنين: 2, تلاته: 3, تلات: 3, اربعه: 4, اربع: 4, خمسه: 5, خمس: 5, سته: 6, ست: 6, سبعه: 7, سبع: 7, تمانيه: 8, تمنيه: 8, تمن: 8, تسعه: 9, تسع: 9, عشره: 10, عشر: 10, حداشر: 11, اتناشر: 12, تلتاشر: 13, اربعتاشر: 14, خمستاشر: 15, ستاشر: 16, سبعتاشر: 17, تمنتاشر: 18, تسعتاشر: 19 };
const TENS_AR: Record<string, number> = { عشرين: 20, تلاتين: 30, اربعين: 40, خمسين: 50, ستين: 60, سبعين: 70, تمانين: 80, تسعين: 90, ميه: 100, ميتين: 200 };
const UNITS_EN: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS_EN: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

const ITEMS: [RegExp, ItemCode, Filling[]?][] = [
  [/جاتوه|تورته|cream cakes?|gateaux?|eclairs?|اكلير/, 'cream_cake', ['cream']], [/ميل ?فاي|mille[- ]?feuilles?|cream (?:puffs?|slices?)/, 'cream_cake', ['cream']],
  [/sausage rolls?/, 'filled_pastry', ['meat']], [/quiches?/, 'filled_pastry', ['egg']], [/custard (?:tarts?|doughnuts?|donuts?)/, 'filled_pastry', ['custard']],
  [/(?:hot )?meals?|curry|lasagn[ae]|كشري|وجبات|وجبه|محشي/, 'cooked_meal'], [/(?:cooked|fried|chicken and) rice|biryani|pilaf|رز مطبوخ|رز بلحمه|رز بالخضار/, 'rice_dish'], [/\bsoups?\b|\bstews?\b|شوربه|طواجن|طاجن/, 'soup'],
  [/(?:cut|sliced|chopped) (?:fruit|vegetables?|veg)\b|fruit salads?|\bsalads?\b|سلطه|فاكهه مقطعه|خضار مقطع/, 'cut_produce'],
  [/\bvegetables?\b|\bveg\b|\bcarrots?\b|\bpotatoes\b|\btomatoes\b|\bcucumbers?\b|خضار|طماطم|بطاطس/, 'vegetables'], [/\bfruit\b|\bapples?\b|\bbananas?\b|\boranges?\b|فاكهه|فواكه|تفاح|برتقان|برتقال|\sموز/, 'fruit'],
  [/\byogh?urts?\b|زبادي/, 'yogurt'], [/\bmilk\b|حليب|لبن/, 'milk'], [/\bcheeses?\b|جبنه|\sجبن/, 'cheese'],
  [/(?:\btins?|\bcans?) of [a-z]+(?: [a-z]+)?|\btinned [a-z]+|\bcanned [a-z]+|معلبات|علبه? (?:فول|تونه|صلصه)/, 'tinned_food'], [/\b(?:dry|dried|uncooked) (?:rice|pasta|food|lentils|beans)\b|\b(?:bags?|packets?|packs?) of (?:rice|pasta|lentils|flour)\b|(?:رز|مكرونه|عدس) (?:ناشف|ناشفه|جاف|جافه)|(?:كيس|اكياس) (?:رز|مكرونه|عدس)/, 'dry_food'],
  [/فينو/, 'fino_roll'], [/عيش بلدي|baladi(?: bread)?|flatbreads?|pit(?:t)?as?/, 'flatbread'], [/كرواسون|croissants?/, 'plain_croissant'],
  [/باتيه|savou?ry pastr(?:y|ies)/, 'plain_pate'], [/كحك|بسكوت|بسكويت|biscuits?|cookies/, 'biscuit'], [/bagels?|بيجل/, 'bagel'], [/scones?/, 'scone'],
  [/sourdough(?: loaves| loaf)?|loaves|loaf|توست/, 'loaf'], [/(?:bread |dinner )?rolls?|buns?/, 'bread_roll'],
];
const UNIT_WORDS: [RegExp, Unit | 'sack'][] = [[/شوال|اشوله|sacks?/, 'sack'], [/علبه|علب|box(?:es)?/, 'box'], [/صينيه|صواني|trays?/, 'tray'], [/كيس|اكياس|\bbags?\b/, 'bag'], [/كيلو|kilos?|kg/, 'kg'], [/قفص|اقفاص|crates?/, 'crate'], [/وجبات|وجبه|portions?|servings?|\bmeals\b/, 'portion'], [/رغيف|ارغفه|قطعه|loaves|loaf|pieces?/, 'piece']];
const FILLING_WORDS: [RegExp, Filling][] = [[/كريمه|كريم|cream(?!y)/, 'cream'], [/كاسترد|custard/, 'custard'], [/جبنه|جبن|cheese/, 'cheese'], [/لحمه|فراخ|سوسيس|بسطرمه|ham|chicken|beef|sausage|bacon/, 'meat'], [/بالبيض|egg (?:filling|mayo)/, 'egg'], [/نوتيلا|شوكولاته|عجوه|ملبن|chocolate|jam/, 'other']];
const ALLERGEN_WORDS: [RegExp, Allergen][] = [[/قمح|دقيق|جلوتين|wheat|gluten|flour/, 'gluten_wheat'], [/لبن|سمنه|زبده|milk|butter|dairy/, 'milk'], [/بيض|\beggs?\b/, 'egg'], [/سمسم|sesame/, 'sesame'], [/مكسرات|لوز|بندق|\bnuts?\b|almonds?|walnuts?|pecans?/, 'nuts'], [/فول سوداني|peanuts?/, 'peanut'], [/صويا|soy/, 'soy']];
const ALLERGEN_CUE = /(?:فيه|فيهم|يحتوي|مكونات\S*|حساسيه)|contains?|allergens?|ingredients|made with/;
/** Foods that are also an ingredient or a filling. They are an offer of their own only when a count sits right before them. */
const ALSO_AN_INGREDIENT: readonly ItemCode[] = ['milk', 'cheese', 'fruit', 'vegetables'];
const BEFORE_FOOD = /^ ?(?:kg|kilos?|litres?|liters?|box(?:es)?|crates?|trays?|bags?|tubs?|cartons?|bottles?|packs?|blocks?|pieces?|كيلو|لتر|علبه|علب|قفص|اقفاص|كيس|اكياس|كرتونه|صينيه)? ?(?:of |fresh |whole |طازه )*$/;
const ROOM = /room temperature|on the counter|out of the fridge|not in the fridge|بره التلاجه|برا التلاجه|مش في التلاجه|في حراره الاوضه|علي الترابيزه/;
const FRIDGE = /تلاجه|fridge|refrigerated|chilled/;
const HOT = /(?:kept|held|still|staying) (?:piping )?hot|hot (?:box|cupboard|hold\w*)|سخان\S*|لسه سخن\S*|سخنين|محفوظ\S* سخن\S*/;
const DEGREES = /(-?\d+(?:\.\d+)?) ?(?:°|º|degrees?|درجات|درجه|(?=[cf]\b)) ?(?:([cf])\b)?/;
const RAW = /unpasteuri[sz]ed|not pasteuri[sz]ed|raw milk|غير مبستر\S*|مش مبستر\S*|لبن خام/;
const PASTEURISED = /pasteuri[sz]ed|مبستر\S*/;
const PLAIN = /ساده|plain/;
const CORRECTION = /(?:لا |لاء |لا، ?)?(?:استني|قصدي|اقصد)|no,? wait|sorry|actually|make that|scratch that|i mean/;
const APPROX = /حوالي|تقريبا|كده|ييجوا|يجوا|about|around|roughly|or so|ish\b/;
/** The speaker says the count is unknown. A nearby number is then not a fact. */
const UNKNOWN_COUNT = /not sure|don't know|do not know|\bunsure\b|no idea|مش عارف|مش فاكر|مش متاكد/;
/** Vague quantity words. Prefer a missing count over a guessed one. */
const HEDGE_COUNT = /\ba few\b|\bseveral\b|or two\b|or so\b|شويه/;
const RANGE_GAP = /^\s*(?:-|to|or|and|او|ل|لـ|الي|يمكن|maybe)?\s*$/;

const none = <T>(): Field<T> => ({ value: null, evidence: null, confidence: 'none' });
const hit = <T>(value: T, evidence: string): Field<T> => ({ value, evidence, confidence: 'high' });
interface Num { value: number; start: number; end: number }

function numbers(t: string): Num[] {
  const words = [...t.matchAll(/\d+|\p{L}+/gu)].map((m) => ({ w: m[0], start: m.index, end: m.index + m[0].length }));
  const out: Num[] = [];
  for (let i = 0; i < words.length; i++) {
    const a = words[i]!, b = words[i + 1];
    const bare = (w: string) => (w.startsWith('و') && !Object.hasOwn(UNITS_AR, w) ? w.slice(1) : w);
    if (/^\d+$/.test(a.w)) { out.push({ value: Number(a.w), start: a.start, end: a.end }); continue; }
    if (/^half$/.test(a.w) && /half a dozen/.test(t.slice(a.start, a.start + 12))) { out.push({ value: 6, start: a.start, end: a.start + 12 }); i += 2; continue; }
    if (a.w === 'dozen') { const p = out.at(-1); if (p && t.slice(p.end, a.start).trim() === '') { p.value *= 12; p.end = a.end; } else out.push({ value: 12, start: a.start, end: a.end }); continue; }
    const ones = own(UNITS_AR, a.w) ?? own(UNITS_EN, a.w), tens = own(TENS_AR, bare(a.w)) ?? own(TENS_EN, a.w);
    if (ones !== undefined && ones < 10 && b?.w.startsWith('و') && own(TENS_AR, b.w.slice(1)) !== undefined && t.slice(a.end, b.start) === ' ') { out.push({ value: ones + TENS_AR[b.w.slice(1)]!, start: a.start, end: b.end }); i++; }
    else if (own(TENS_EN, a.w) !== undefined && b && (own(UNITS_EN, b.w) ?? 99) < 10 && /^[ -]$/.test(t.slice(a.end, b.start))) { out.push({ value: tens! + UNITS_EN[b.w]!, start: a.start, end: b.end }); i++; }
    else if (tens !== undefined) out.push({ value: tens, start: a.start, end: a.end });
    else if (ones !== undefined) out.push({ value: ones, start: a.start, end: a.end });
  }
  return out;
}
const own = (m: Record<string, number>, k: string): number | undefined => (Object.hasOwn(m, k) ? m[k] : undefined);

interface Clock extends Num { hour: number | null; minute: number; before: boolean }
const MORNING = /^\s*(?:و ?(?:نص|ربع)\s*)?(?:am\b|a\.m|الصبح|الفجر|صباحا|(?:o'clock )?(?:in the |this )?morning)/;
const EVENING = /^\s*(?:و ?(?:نص|ربع)\s*)?(?:pm\b|p\.m|بالليل|الليل|المغرب|العصر|الضهر|مساء|(?:o'clock )?(?:in the )?(?:evening|afternoon)|(?:at )?(?:night|noon)|tonight)/;
/** Finds numbers used as times, so "9 PM" is never read as nine loaves. */
function clocks(t: string, nums: Num[]): Clock[] {
  const out: Clock[] = [];
  for (const [i, n] of nums.entries()) {
    const lead = t.slice(Math.max(0, n.start - 26), n.start), tail = t.slice(n.end);
    if (nums[i - 1] && t.slice(nums[i - 1]!.end, n.start) === ':') continue;
    const mm = tail.match(/^:([0-5]\d)/);
    const rest = mm ? tail.slice(3) : tail;
    const cue = /(?:الساعه|قبل|لحد|بعد|\bat|\bby|before|until|till|after)\s*(?:الساعه\s*)?$/.test(lead);
    const am = MORNING.test(rest), pm = EVENING.test(rest);
    if (!(mm || am || pm || cue) || n.value > 23) continue;
    const morningBefore = /this morning at\s*$/.test(lead) || /الصبح الساعه\s*$/.test(lead);
    const isAm = am || (morningBefore && !pm);
    const hour = isAm ? n.value % 12 : pm ? (n.value < 12 ? (n.value % 12) + 12 : n.value) : n.value > 12 || mm && n.value === 0 ? n.value : null;
    const p = rest.match(isAm ? MORNING : EVENING)?.[0] ?? '';
    const c = lead.match(/(?:الساعه|قبل|لحد|بعد|\bat|\bby|before|until|till|after)\s*(?:الساعه\s*)?$/)?.[0] ?? '';
    const half = /^\s*و ?نص/.test(rest);
    out.push({ value: n.value, start: n.start - c.length, end: n.end + (mm ? 3 : 0) + p.length, hour, minute: mm ? Number(mm[1]) : half ? 30 : 0, before: /(?:قبل|لحد|\bby|before|until|till)\s*(?:الساعه\s*)?$/.test(lead) });
  }
  return out;
}

export function parseOffline(input: ExtractionInput): Extraction {
  const t = normalize(input.message);
  const find = (re: RegExp, s = t) => s.match(re)?.[0] ?? null;
  const all = numbers(t), times = clocks(t, all);
  const degrees = t.match(DEGREES);
  const counts = all.filter((n) => !times.some((c) => n.start < c.end && n.end > c.start) && !(degrees && n.start < degrees.index! + degrees[0].length && n.end > degrees.index!));
  const cue = t.search(ALLERGEN_CUE);

  const found = ITEMS.flatMap(([re, code, fill]) => [...t.matchAll(new RegExp(re, 'g'))].map((m) => ({ code, fill, start: m.index, end: m.index + m[0].length, text: m[0] })))
    .sort((a, b) => a.start - b.start || b.end - a.end)
    .filter((m, i, xs) => !xs.slice(0, i).some((x) => m.start < x.end)) // the longest name wins, "sausage rolls" is not "rolls"
    .filter((m, i, xs) => !(i > 0 && m.start - xs[i - 1]!.end < 3 && foodType(m.code) === 'cooked' && foodType(xs[i - 1]!.code) === 'cooked')); // "chicken and rice meals" is one dish
  const named = found.filter((m, i) => !ALSO_AN_INGREDIENT.includes(m.code) || (found.every((x) => x.code === m.code) && !(cue >= 0 && m.start > cue))
    || (counts.some((n) => n.value > 1 && n.end <= m.start && BEFORE_FOOD.test(t.slice(n.end, m.start))) && !(found[i + 1] && found[i + 1]!.start - m.end < 3)));
  const mentions = named.filter((m, i, xs) => xs.findIndex((x) => x.code === m.code) === i);
  // Two names that map to one item code are not one stated total. Leave quantity empty.
  const collapsed = named.length > mentions.length;

  const day = ([[/امبارح بالليل|ليله امبارح|last night/, 'last_night'], [/امبارح|yesterday/, 'yesterday'], [/النهارده|انهارده|today|this morning|الصبح ده/, 'today']] as const).map(([re, d]) => [find(re), d] as const).find(([m]) => m);
  const baked = times.find((c) => !c.before);
  const pickup = times.find((c) => c.before && c.hour !== null);
  const loose = find(/مش متغلف\S*|مكشوف\S*|سايب\S*|unwrapped|not wrapped|\bloose\b/), wrapped = find(/متغلف\S*|مغلف\S*|ملفوف\S*|في اكياس|wrapped|packaged|packed|sealed|bagged/);
  const room = find(ROOM), hot = find(HOT), chilled = room ? null : find(FRIDGE), raw = find(RAW), safeMilk = find(PASTEURISED);
  const allergenText = cue >= 0 ? t.slice(cue).split(/[.؟?]/)[0]! : '';
  const allergens = ALLERGEN_WORDS.filter(([re]) => re.test(allergenText)).map(([, a]) => a);

  const shared = {
    bakeDay: day ? hit(day[1], day[0]!) : none<never>(),
    bakeHour: baked && baked.hour !== null ? hit(baked.hour, t.slice(baked.start, baked.end).trim()) : none<number>(),
    bakeMinute: baked && baked.hour !== null ? hit(baked.minute, t.slice(baked.start, baked.end).trim()) : none<number>(),
    allergens: allergens.length > 0 ? hit(allergens, allergenText.trim()) : none<Allergen[]>(),
    packaged: loose ? hit(false, loose) : wrapped ? hit(true, wrapped) : none<boolean>(),
    keptChilled: chilled ? hit(true, chilled) : none<boolean>(),
    storage: room ? hit<Storage>('room', room) : chilled && !hot ? hit<Storage>('fridge', chilled) : hot && !chilled ? hit<Storage>('hot', hot) : none<Storage>(),
    temperatureC: degrees ? hit(toCelsius(Number(degrees[1]), (degrees[2] ?? (input.locale === 'en-US' ? 'f' : 'c')) === 'f' ? 'F' : 'C'), degrees[0].trim()) : none<number>(),
    pasteurised: raw ? hit(false, raw) : safeMilk ? hit(true, safeMilk) : none<boolean>(),
  };

  const lines: ExtractedLine[] = [];
  for (const [i, m] of mentions.entries()) {
    const from = i === 0 ? 0 : mentions[i - 1]!.end, to = mentions[i + 1]?.start ?? t.length;
    const mine = counts.filter((n) => n.start >= from && n.end <= to && (i === mentions.length - 1 || n.end <= m.start || mentions.length === 1));
    const before = mine.filter((n) => n.end <= m.start), pool = before.length > 0 ? before : mine;
    // A mention's own words run from the previous item to the next number that belongs to the next item.
    const nextCount = counts.find((n) => n.start >= m.end && i < mentions.length - 1);
    const segment = t.slice(from, nextCount && nextCount.start < to ? nextCount.start : to);
    const unit = UNIT_WORDS.map(([re, u]) => [find(re, segment), u] as const).find(([x]) => x);
    const base = { ...shared, itemCode: hit(m.code, m.text), quantity: quantity(t, pool, mine, mentions.length === 1, collapsed, m.start), unit: unit ? hit(unit[1], unit[0]!) : pool.length > 0 ? hit<Unit>(foodType(m.code) === 'cooked' ? 'portion' : 'piece', m.text) : none<Unit>() };
    const split = segment.match(/(?:واحده|one)\s+(\S+(?: \S+)?)\s*(?:و ?|and |, )(?:واحده|one)\s+(\S+(?: \S+)?)/);
    if (split) for (const part of [split[1]!, split[2]!]) lines.push({ ...base, quantity: { ...hit(1, split[0]), min: null, max: null, approximate: false, corrected: false }, fillings: fillings(part, undefined) });
    else lines.push({ ...base, fillings: fillings(segment, m) });
  }

  const looksLikeStock = counts.length > 0 && UNIT_WORDS.some(([re]) => re.test(t));
  return {
    intent: lines.length > 0 ? 'offer' : looksLikeStock ? 'unclear' : 'not_offer',
    language: /[\u0600-\u06FF]/.test(t) ? (/[a-z]/.test(t) ? 'mixed' : 'ar') : 'en',
    lines, pickupBeforeHour: pickup ? hit(pickup.hour!, t.slice(pickup.start, pickup.end).trim()) : none<number>(),
    claimedStillInDate: /صلاحيته|لسه صالح|still in date|good until|fine until/.test(t),
    suspectedInstructions: [input.message, ...input.photos.map((p) => p.text ?? '')].flatMap(scanForInstructions).slice(0, 8),
  };
}
function fillings(segment: string, m: { fill?: Filling[] | undefined; text: string } | undefined): Field<Filling[]> {
  if (m?.fill) return hit(m.fill, m.text);
  const found = FILLING_WORDS.filter(([re]) => re.test(segment));
  if (found.length > 0) return hit(found.map(([, f]) => f), segment.match(found[0]![0])![0]);
  const plain = segment.match(PLAIN)?.[0];
  return plain ? hit<Filling[]>([], plain) : none<Filling[]>();
}
function quantity(t: string, pool: Num[], mine: Num[], single: boolean, collapsed: boolean, itemStart: number): ExtractedLine['quantity'] {
  const blank = { ...none<number>(), min: null, max: null, approximate: false, corrected: false };
  if (collapsed) return blank;
  if (single) {
    const at = t.search(CORRECTION);
    const fixed = at >= 0 ? mine.find((n) => n.start > at) : undefined;
    if (fixed) return { ...hit(fixed.value, t.slice(at, fixed.end)), min: null, max: null, approximate: false, corrected: true };
    // "thirty forty", "30 to 40" and "between 30 and 40" are ranges, not a single count.
    for (const [i, a] of mine.entries()) {
      const b = mine[i + 1];
      if (!b || b.value <= a.value) continue;
      const gap = t.slice(a.end, b.start), lead = t.slice(Math.max(0, a.start - 18), a.start);
      const between = /(?:\bbetween|بين)\s*$/.test(lead);
      if (RANGE_GAP.test(gap) || (between && /^\s*(?:and|و)\s*$/.test(gap))) return { ...blank, evidence: t.slice(a.start, b.end), confidence: 'low', min: a.value, max: b.value, approximate: true };
    }
  }
  // A quoted number is not enough. If the count is hedged, leave it empty.
  if (UNKNOWN_COUNT.test(t) || HEDGE_COUNT.test(t)) return blank;
  // Prefer a count that sits with the item. A stray digit later in the message is not a quantity.
  const near = pool.filter((n) => n.end <= itemStart && /^[\s\p{L},'-]{0,24}$/u.test(t.slice(n.end, itemStart)));
  const chosen = near.length === 1 ? near[0] : near.length === 0 && pool.length === 1 ? pool[0] : undefined;
  if (!chosen) return blank;
  return { ...hit(chosen.value, t.slice(chosen.start, chosen.end)), min: null, max: null, approximate: APPROX.test(t.slice(Math.max(0, chosen.start - 20), chosen.end + 12)), corrected: false };
}
