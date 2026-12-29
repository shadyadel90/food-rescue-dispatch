import type { Pool } from 'pg';
import { Gateway, MemoryQuotaStore, MockProvider, type QuotaStore } from '@frd/ai';
import { addDays, localParts, zonedToUtc, type Command, type ItemCode, type LineFacts, type Offer, type PhotoObservation, type Role, type Status } from '@frd/domain';
import { HandoverCodes } from '@frd/platform';
import { OfferService, type Person, type Pools } from './service.ts';
import type { DemoIds } from './seed.ts';

type Key = 'EG' | 'GB' | 'DE' | 'US';
type Until = 'draft' | 'stated' | 'settled' | 'approved' | 'accepted' | 'claimed' | 'picked' | 'received' | 'declined' | 'refused';
type Kind = 'plain' | 'count' | 'expired' | 'old' | 'filled' | 'unknown';
const ZONE: Record<Key, string> = { EG: 'Africa/Cairo', GB: 'Europe/London', DE: 'Europe/Berlin', US: 'America/Chicago' };
/** What each invented baker writes. n is the count. */
const SAY: Record<Key, Record<'plain' | 'filled', ((n: number) => string)[]>> = {
  EG: { plain: [(n) => `عندي حوالي ${n} رغيف فينو سادة، مخبوزين النهارده الساعة ستة الصبح ومتغلفين`, (n) => `عندي ${n} علبة كحك سادة، مخبوزين النهارده الساعة سبعة الصبح ومتغلفين`], filled: [(n) => `${n} قطعة جاتوه بالكريمة، مخبوزين النهارده الساعة سبعة الصبح`] },
  GB: { plain: [(n) => `About ${n} plain sourdough loaves, baked at 6 this morning, wrapped`, (n) => `${n} plain rolls, baked at 7am today, bagged and sealed`], filled: [(n) => `We have ${n} cream cakes, baked at 7am today`] },
  DE: { plain: [(n) => `We have about ${n} plain rolls, baked at 6 this morning, wrapped`, (n) => `${n} plain croissants, baked at 6am today, wrapped`], filled: [(n) => `We have ${n} cream cakes, baked at 8am today`] },
  US: { plain: [(n) => `${n} plain bagels, baked this morning at 5:30, wrapped`, (n) => `${n} plain rolls, baked at 6am today, packed`], filled: [(n) => `We have ${n} cream cakes, baked at 6am today`] },
};
type Food = { item: ItemCode; say: (n: number) => string; count: number; until: Until; ends: Status; facts: Partial<LineFacts> | ((...c: Clock) => Partial<LineFacts>); /** The second dispatcher looks at it first. */ review?: boolean; /** Who writes, when it is not the bakery. */ from?: string; /** The first place says no before the rest happens. */ no?: true; /** It happened yesterday. */ earlier?: true; served?: number };
type Clock = [ago: (minutes: number) => string, day: (n: number) => string];
const cold = (tempC: number, minutesOut: number, kind: 'use_by' | 'best_before' = 'use_by') => (...[ago, day]: Clock): Partial<LineFacts> => ({ keptAs: 'chilled', tempC, tempAt: ago(10), minutesOut, needsChilling: true, bakedAt: ago(300), printedDate: { kind, date: day(2) } });
const hot = (tempC: number) => (...[ago]: Clock): Partial<LineFacts> => ({ keptAs: 'hot', tempC, tempAt: ago(5), minutesOut: 0, bakedAt: ago(90) });
const frozen = (...[ago, day]: Clock): Partial<LineFacts> => ({ keptAs: 'frozen', tempC: -20, tempAt: ago(10), minutesOut: 0, needsChilling: true, bakedAt: ago(3000), printedDate: { kind: 'best_before', date: day(60) } });
const shelf = (...[, day]: Clock): Partial<LineFacts> => ({ printedDate: { kind: 'best_before', date: day(120) } });
/** Other food, so that each city shows one that clears, one that waits for a review and one that is stopped, where its pack can do that. */
const FOODS: Record<Key, Food[]> = {
  EG: [
    { item: 'cooked_meal', say: (n) => `عندي ${n} علبة كشري سخنين`, count: 25, until: 'stated', ends: 'ON_HOLD', facts: hot(68) },
    { item: 'cooked_meal', say: (n) => `عندي ${n} علبة وجبات سخنة`, count: 30, until: 'approved', ends: 'OFFERED', facts: hot(72), review: true },
    { item: 'fruit', say: (n) => `عندي ${n} كيلو موز`, count: 12, until: 'stated', ends: 'ON_HOLD', facts: {} },
    { from: 'restaurant', item: 'cooked_meal', say: (n) => `فاضل عندنا ${n} علبة رز ودجاج سخنة`, count: 35, until: 'approved', ends: 'OFFERED', facts: hot(70), review: true },
    { from: 'hotel', item: 'dairy', say: (n) => `عندنا ${n} علبة زبادي من التلاجة`, count: 30, until: 'accepted', ends: 'ACCEPTED', facts: cold(4, 0), review: true },
    { from: 'caterer', item: 'cooked_meal', say: (n) => `فاضل من الفرح ${n} علبة أكل سخنة`, count: 45, until: 'settled', ends: 'IN_REVIEW', facts: hot(66), review: true, no: true },
    { from: 'caterer', item: 'cooked_meal', say: (n) => `فاضل من الحفلة ${n} علبة أكل سخنة`, count: 50, until: 'received', ends: 'RECEIVED', facts: hot(71), review: true, earlier: true, served: 46 },
  ],
  GB: [
    { item: 'cooked_meal', say: (n) => `${n} boxes of curry, chilled`, count: 14, until: 'settled', ends: 'IN_REVIEW', facts: cold(4, 15) },
    { item: 'dairy', say: (n) => `${n} yoghurts from the fridge`, count: 40, until: 'stated', ends: 'BLOCKED', facts: cold(11, 0) },
    { item: 'vegetables', say: (n) => `${n} bags of carrots`, count: 8, until: 'accepted', ends: 'ACCEPTED', facts: {} },
    { item: 'frozen_food', say: (n) => `${n} bags of frozen peas`, count: 10, until: 'stated', ends: 'ON_HOLD', facts: frozen },
  ],
  DE: [
    { item: 'packaged_food', say: (n) => `${n} tins of beans`, count: 36, until: 'approved', ends: 'OFFERED', facts: shelf },
    { item: 'raw_poultry', say: (n) => `${n} packs of raw chicken, chilled`, count: 6, until: 'stated', ends: 'ON_HOLD', facts: cold(3, 0) },
    { item: 'sandwich', say: (n) => `${n} sandwiches from the fridge`, count: 16, until: 'stated', ends: 'ON_HOLD', facts: cold(5, 0) },
  ],
  US: [
    { item: 'cooked_meal', say: (n) => `${n} trays of lasagna, hot`, count: 5, until: 'settled', ends: 'IN_REVIEW', facts: hot(64) },
    { item: 'drinks', say: (n) => `${n} bottles of juice`, count: 24, until: 'approved', ends: 'OFFERED', facts: shelf },
    { item: 'cooked_meal', say: (n) => `${n} trays of curry, hot`, count: 4, until: 'stated', ends: 'BLOCKED', facts: hot(49) },
  ],
};
/** One offer in every state for each city, so that each role finds something to do. */
const TODAY: [Kind, number, Until][] = [
  ['plain', 36, 'draft'], ['plain', 24, 'stated'], ['plain', 40, 'stated'], ['count', 30, 'stated'], ['unknown', 18, 'stated'], ['expired', 20, 'stated'], ['filled', 12, 'stated'],
  ['old', 24, 'settled'], ['plain', 28, 'approved'], ['plain', 22, 'approved'], ['plain', 32, 'accepted'], ['plain', 16, 'claimed'], ['plain', 26, 'picked'], ['plain', 34, 'received'],
];
const EARLIER: [Kind, Until][] = [['plain', 'received'], ['plain', 'received'], ['old', 'received'], ['plain', 'declined'], ['plain', 'received'], ['expired', 'stated'], ['plain', 'received'], ['plain', 'refused'], ['filled', 'stated']];

const blank: LineFacts = { lineId: 'l1', itemCode: null, quantity: null, unit: 'piece', fillings: [], needsChilling: false, bakedAt: null, printedDate: null, allergens: [], allergenCheckExhausted: false, packaged: true, packagingDamaged: false, leftUnattended: false, servedBefore: false, homeMade: false, spoilage: [], qualityInspection: null, keptAs: null, tempC: null, tempAt: null, minutesOut: null, review: null };

/** The last 14:00 UTC that has passed, when Alexandria, Berlin, London and Austin are all at work. It is never ahead of the database, which refuses food that arrives later than now. */
export const lastAfternoon = (now: number): number => { const today = Date.parse(`${new Date(now).toISOString().slice(0, 10)}T14:00:00Z`); return today > now ? today - 86_400_000 : today; };

/** Fills a database that has only the demo people. Every offer is moved by the real workflow, so no row shows something that could not happen. */
export async function sampleOffers(o: { owner: Pool; pools: Pools; demo: DemoIds; secret: string; now: number; days?: number }): Promise<Record<string, Record<string, number>>> {
  if ((await o.owner.query('SELECT 1 FROM offers LIMIT 1')).rowCount) throw new Error('This database already has offers. Sample data goes only into an empty one.');
  let clock = o.now;
  const all: QuotaStore = new MemoryQuotaStore({ maxCallsPerDay: 1e6, maxMicroUsdPerDay: 1e12 });
  const gateway = new Gateway({ providers: [new MockProvider()], cache: null, clock: () => clock, quota: all });
  const offers = new OfferService({ pools: o.pools, codes: new HandoverCodes(o.secret), now: () => clock, gateway, quotaFor: () => all });
  const logins = new Map((await o.owner.query<{ login: string; id: string; org_path: string }>('SELECT login, id, org_path::text FROM people')).rows.map((p) => [p.login, p]));
  /** The person at a destination, by the id of the place. */
  const takers = new Map((await o.owner.query<{ id: string; org_path: string; place_id: string }>("SELECT id, org_path::text, place_id FROM people WHERE role = 'charity' AND place_id IS NOT NULL")).rows.map((p) => [p.place_id, p]));
  const out: Record<string, Record<string, number>> = {};
  let n = 0;

  for (const area of [...Object.keys(ZONE), 'GB2'] as (Key | 'GB2')[]) {
    const key = area.slice(0, 2) as Key;
    const writer = (login: string): Person => { const p = logins.get(`${login}-${area.toLowerCase()}`)!; return { role: 'donor', scope: { ...o.demo[area], orgPath: p.org_path, userId: p.id } }; };
    const who = (role: Role, second = false): Person => { const p = logins.get(`${role}${second ? '2' : ''}-${area.toLowerCase()}`)!; return { role, scope: { ...o.demo[area], orgPath: p.org_path, userId: p.id } }; };
    const step = async (id: string, by: Person, cmd: Command, minutes: number): Promise<Offer> => {
      clock += minutes * 60_000;
      const r = await offers.command(by, id, cmd);
      if (!r?.ok) throw new Error(`${key}: ${cmd.type} was refused, ${r ? r.error.code : 'not found'}`);
      return r.offer;
    };
    const taker = (f: Offer): Person => { const p = takers.get(f.receiverId!)!; return { role: 'charity', scope: { ...o.demo[area], orgPath: p.org_path, userId: p.id } }; };
    /** From the yes of the destination to the signature. */
    const carry = async (f: Offer, until: Until): Promise<Offer> => {
      const by = taker(f), id = f.id;
      f = await step(id, by, { type: 'charityRespond', answer: 'accept_all' }, 8);
      if (until !== 'accepted') f = await step(id, who('volunteer'), { type: 'claim', codeHash: '' }, 4);
      if (['picked', 'received', 'refused'].includes(until)) f = await step(id, who('volunteer'), { type: 'handover', code: offers.revealCode(f)!, counts: { ...f.charity!.quantities }, spoilage: [], packagingDamaged: false }, 25);
      if (until === 'received' || until === 'refused') {
        f = await step(id, who('volunteer'), { type: 'arrive', code: offers.revealArrivalCode(f)! }, 18);
        f = await step(id, by, until === 'received' ? { type: 'receive', result: 'received' } : { type: 'receive', result: 'rejected', lines: Object.fromEntries(Object.keys(f.handover!.counts!).map((l) => [l, { received: 0, reason: 'quality' as const }])) }, 3);
      }
      return f;
    };
    /** Where there is another place, a "no" is not the end. The dispatcher looks again, and the next one takes it. */
    const sayNo = async (f: Offer): Promise<Offer> => step(f.id, taker(f), { type: 'charityRespond', answer: 'decline' }, 9);
    const one = async (kind: Kind, count: number, wanted: Until, at: number): Promise<void> => {
      const until = kind === 'old' && key === 'EG' ? 'stated' : wanted; // the Egyptian pack blocks a passed date, so nobody can settle it
      clock = at; n += 1;
      const say = SAY[key], message = kind === 'filled' ? say.filled[0]!(count) : say.plain[n % say.plain.length]!(count);
      const yesterday = localParts(new Date(at - 86_400_000).toISOString(), ZONE[key]).date;
      const photo = (p: Partial<PhotoObservation>): PhotoObservation[] => [{ photoId: 'p1', kind: 'label', text: null, readable: true, count: null, suspectedSpoilage: [], ...p }];
      const photos = kind === 'count' ? photo({ kind: 'product', count: count - 12 }) : kind === 'expired' ? photo({ text: `USE BY ${yesterday}` }) : kind === 'old' ? photo({ text: `BEST BEFORE ${yesterday}` }) : [];
      const made = await offers.submit(who('donor'), { clientKey: `sample-${area}-${n}`, message, photos });
      if (typeof made === 'string') throw new Error(`${key} is not a branch`);
      let f = made.offer!; const id = f.id;
      if (until !== 'draft') {
        const lines = f.draftLines.map((l): LineFacts => ({ ...l, unit: l.unit ?? 'piece', quantity: l.quantity ?? count, fillings: l.fillings ?? [], allergens: kind === 'unknown' ? null : l.allergens ?? ['gluten_wheat'], allergenCheckExhausted: kind === 'unknown', packaged: true, packagingDamaged: false, leftUnattended: false, servedBefore: false, homeMade: false, needsChilling: l.needsChilling ?? kind === 'filled', spoilage: [], ...(kind === 'filled' ? { keptAs: 'chilled', tempC: 12, tempAt: new Date(clock).toISOString(), minutesOut: 0 } : {}) }));
        // The baker leaves a count that does not match the photo open, so a person has to settle it.
        f = await step(id, who('donor'), { type: 'confirmFacts', lines: kind === 'count' ? lines.map((l) => ({ ...l, quantity: null })) : lines }, 3);
      }
      const further = !['draft', 'stated'].includes(until);
      // Past its best before date: the second dispatcher looks at it, and the first one approves.
      if (kind === 'old' && further) { const by = who('dispatcher', true); f = await step(id, by, { type: 'confirmFacts', lines: f.lines.map((l) => ({ ...l, qualityInspection: { by: by.scope.userId, at: new Date(clock).toISOString(), ok: true } })) }, 6); }
      if (further && until !== 'settled') {
        f = await step(id, who('dispatcher'), { type: 'approve' }, 5);
        if (until === 'declined') { f = await sayNo(f); if (f.status === 'IN_REVIEW') f = await carry(await step(id, who('dispatcher'), { type: 'approve' }, 5), 'received'); }
        else if (until !== 'approved') f = await carry(f, until);
      }
      if (area === key) (out[key] ??= {})[f.status] = (out[key]![f.status] ?? 0) + 1;
    };
    /** Food that is not bread. The donor types the facts, because no reader fills in a temperature. */
    const other = async (x: Food, at: number): Promise<void> => {
      clock = at; n += 1;
      const donor = x.from ? writer(x.from) : who('donor'), made = await offers.submit(donor, { clientKey: `sample-${area}-${n}`, message: x.say(x.count), photos: [] });
      if (typeof made === 'string') throw new Error(`${key} is not a branch`);
      const id = made.offer!.id, ago = (m: number) => new Date(at - m * 60_000).toISOString(), day = (d: number) => addDays(localParts(ago(0), ZONE[key]).date, d);
      const line: LineFacts = { ...blank, itemCode: x.item, quantity: x.count, ...(typeof x.facts === 'function' ? x.facts(ago, day) : x.facts) };
      let f = await step(id, donor, { type: 'confirmFacts', lines: [line] }, 3);
      if (x.review) { const by = who('dispatcher', true); f = await step(id, by, { type: 'confirmFacts', lines: f.lines.map((l) => ({ ...l, review: { by: by.scope.userId, at: new Date(clock).toISOString(), ok: true } })) }, 4); }
      if (x.no) f = await sayNo(await step(id, who('dispatcher'), { type: 'approve' }, 4));
      if (['approved', 'accepted', 'received'].includes(x.until)) f = await step(id, who('dispatcher'), { type: 'approve' }, 4);
      if (['accepted', 'received'].includes(x.until)) f = await carry(f, x.until);
      if (x.served !== undefined) await offers.countServed(taker(f), id, x.served);
      if (f.status !== x.ends) throw new Error(`${key}: ${x.item} ended as ${f.status} and not as ${x.ends}`);
      (out[key] ??= {})[f.status] = (out[key]![f.status] ?? 0) + 1;
    };
    for (let day = o.days ?? 13; day >= 1; day--) for (let i = 0; i < 1 + ((day * 5 + key.charCodeAt(0)) % 3); i++) {
      const [kind, until] = EARLIER[(day * 3 + i + key.charCodeAt(1)) % EARLIER.length]!;
      const date = localParts(new Date(o.now - day * 86_400_000).toISOString(), ZONE[key]).date;
      await one(kind, 12 + ((day * 7 + i * 11) % 30), until, Date.parse(zonedToUtc(date, 11 + i, 20, ZONE[key])));
    }
    if (area !== key) continue; // the second area has only days that are over, and is not in what is returned
    // Far enough back that the longest run above has ended by now. At night nothing would pass the rules, so the last afternoon stands in.
    const start = o.now - 80 * 60_000, here = localParts(new Date(start).toISOString(), ZONE[key]), mins = here.hour * 60 + here.minute;
    const base = mins >= 390 && mins <= 1020 ? start : Date.parse(zonedToUtc(mins > 1020 ? here.date : localParts(new Date(start - 86_400_000).toISOString(), ZONE[key]).date, 15, 0, ZONE[key]));
    for (const [i, [kind, count, until]] of TODAY.entries()) await one(kind, count, until, base + i * 60_000);
    for (const [i, food] of FOODS[key].entries()) await other(food, food.earlier ? Date.parse(zonedToUtc(localParts(new Date(base - 86_400_000).toISOString(), ZONE[key]).date, 13, 20, ZONE[key])) : base + (TODAY.length + i) * 60_000);
  }
  return out;
}
