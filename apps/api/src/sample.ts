import type { Pool } from 'pg';
import { Gateway, MemoryQuotaStore, MockProvider, type QuotaStore } from '@frd/ai';
import { foodType, localParts, zonedToUtc, type Command, type LineFacts, type Offer, type PhotoObservation, type Role } from '@frd/domain';
import { HandoverCodes } from '@frd/platform';
import { OfferService, type Person, type Pools } from './service.ts';
import type { DemoIds } from './seed.ts';

type Key = 'EG' | 'GB' | 'DE' | 'US';
type Until = 'draft' | 'stated' | 'settled' | 'approved' | 'accepted' | 'claimed' | 'picked' | 'received' | 'declined' | 'refused';
type Kind = 'plain' | 'count' | 'expired' | 'old' | 'filled' | 'unknown';
const ZONE: Record<Key, string> = { EG: 'Africa/Cairo', GB: 'Europe/London', DE: 'Europe/Berlin', US: 'America/Chicago' };
/** What each invented donor writes. n is the count. The baked line is the one whose count can disagree with a photo. */
const SAY: Record<Key, Record<'plain' | 'filled', ((n: number) => string)[]>> = {
  EG: { plain: [(n) => `عندي ${n} وجبة محشي، مطبوخين امبارح الساعة تمانية بالليل، في التلاجة على ٤ درجات`, (n) => `عندي ${n} علبة كحك سادة، مخبوزين النهارده الساعة سبعة الصبح ومتغلفين`, (n) => `عندي ${n} كيلو طماطم من سوق النهارده`], filled: [(n) => `${n} قطعة جاتوه بالكريمة، مخبوزين النهارده الساعة سبعة الصبح`] },
  GB: { plain: [(n) => `${n} portions of vegetable curry, cooked yesterday at 6pm, in the fridge at 4 degrees`, (n) => `${n} plain rolls, baked at 7am today, bagged and sealed`, (n) => `${n} boxes of apples, all in good shape`], filled: [(n) => `We have ${n} cream cakes, baked at 7am today`] },
  DE: { plain: [(n) => `${n} portions of lentil soup, cooked yesterday at 7pm, in the fridge at 4 degrees`, (n) => `${n} plain rolls, baked at 6am today, wrapped`, (n) => `${n} crates of carrots, all in good shape`], filled: [(n) => `We have ${n} cream cakes, baked at 8am today`] },
  US: { plain: [(n) => `${n} trays of lasagna, cooked yesterday at 6pm, in the fridge at 38 degrees`, (n) => `${n} plain bagels, baked this morning at 5:30, wrapped`, (n) => `${n} boxes of oranges, all in good shape`], filled: [(n) => `We have ${n} cream cakes, baked at 6am today`] },
};
/** One offer in every state for each city, so that each role finds something to do. */
const TODAY: [Kind, number, Until][] = [
  ['plain', 36, 'draft'], ['plain', 24, 'stated'], ['plain', 40, 'stated'], ['count', 30, 'stated'], ['unknown', 18, 'stated'], ['expired', 20, 'stated'], ['filled', 12, 'stated'],
  ['old', 24, 'settled'], ['plain', 28, 'approved'], ['plain', 22, 'approved'], ['plain', 32, 'accepted'], ['plain', 16, 'claimed'], ['plain', 26, 'picked'], ['plain', 34, 'received'],
];
const EARLIER: [Kind, Until][] = [['plain', 'received'], ['plain', 'received'], ['old', 'received'], ['plain', 'declined'], ['plain', 'received'], ['expired', 'stated'], ['plain', 'received'], ['plain', 'refused'], ['filled', 'stated']];

/** Fills a database that has only the demo people. Every offer is moved by the real workflow, so no row shows something that could not happen. */
export async function sampleOffers(o: { owner: Pool; pools: Pools; demo: DemoIds; secret: string; now: number; days?: number }): Promise<Record<string, Record<string, number>>> {
  if ((await o.owner.query('SELECT 1 FROM offers LIMIT 1')).rowCount) throw new Error('This database already has offers. Sample data goes only into an empty one.');
  let clock = o.now;
  const all: QuotaStore = new MemoryQuotaStore({ maxCallsPerDay: 1e6, maxMicroUsdPerDay: 1e12 });
  const gateway = new Gateway({ providers: [new MockProvider()], cache: null, clock: () => clock, quota: all });
  const offers = new OfferService({ pools: o.pools, codes: new HandoverCodes(o.secret), now: () => clock, gateway, quotaFor: () => all });
  const logins = new Map((await o.owner.query<{ login: string; id: string; org_path: string }>('SELECT login, id, org_path::text FROM people')).rows.map((p) => [p.login, p]));
  const out: Record<string, Record<string, number>> = {};
  let n = 0;

  for (const key of Object.keys(ZONE) as Key[]) {
    const who = (role: Role, second = false): Person => { const p = logins.get(`${role}${second ? '2' : ''}-${key.toLowerCase()}`)!; return { role, scope: { ...o.demo[key], orgPath: p.org_path, userId: p.id } }; };
    const step = async (id: string, by: Person, cmd: Command, minutes: number): Promise<Offer> => {
      clock += minutes * 60_000;
      const r = await offers.command(by, id, cmd);
      if (!r?.ok) throw new Error(`${key}: ${cmd.type} was refused, ${r ? r.error.code : 'not found'}`);
      return r.offer;
    };
    const one = async (kind: Kind, count: number, wanted: Until, at: number): Promise<void> => {
      const until = kind === 'old' && key === 'EG' ? 'stated' : wanted; // the Egyptian pack blocks a passed date, so nobody can settle it
      clock = at; n += 1;
      const say = SAY[key], message = kind === 'filled' ? say.filled[0]!(count) : say.plain[kind === 'count' ? 1 : n % say.plain.length]!(count);
      const yesterday = localParts(new Date(at - 86_400_000).toISOString(), ZONE[key]).date;
      const photo = (p: Partial<PhotoObservation>): PhotoObservation[] => [{ photoId: 'p1', kind: 'label', text: null, readable: true, count: null, suspectedSpoilage: [], ...p }];
      const photos = kind === 'count' ? photo({ kind: 'product', count: count - 12 }) : kind === 'expired' ? photo({ text: `USE BY ${yesterday}` }) : kind === 'old' ? photo({ text: `BEST BEFORE ${yesterday}` }) : [];
      const made = await offers.submit(who('donor'), { clientKey: `sample-${key}-${n}`, message, photos });
      if (made === 'no_branch') throw new Error(`${key} is not a branch`);
      let f = made.offer!; const id = f.id;
      if (until !== 'draft') {
        const lines = f.draftLines.map((l): LineFacts => {
          const baked = foodType(l.itemCode) === 'bakery', produce = foodType(l.itemCode) === 'produce';
          return { ...l, unit: l.unit ?? 'piece', quantity: l.quantity ?? count, fillings: baked ? l.fillings ?? [] : null, allergens: kind === 'unknown' ? null : l.allergens ?? (produce ? [] : ['gluten_wheat']), allergenCheckExhausted: kind === 'unknown', packaged: true, packagingDamaged: false, leftUnattended: false, servedBefore: false, homeMade: false, needsChilling: baked ? l.needsChilling ?? kind === 'filled' : null, spoilage: [] };
        });
        // The donor leaves a count that does not match the photo open, so a person has to settle it.
        f = await step(id, who('donor'), { type: 'confirmFacts', lines: kind === 'count' ? lines.map((l) => ({ ...l, quantity: null })) : lines }, 3);
      }
      const further = !['draft', 'stated'].includes(until);
      // Past its best before date: the second dispatcher looks at it, and the first one approves.
      if (kind === 'old' && further) { const by = who('dispatcher', true); f = await step(id, by, { type: 'confirmFacts', lines: f.lines.map((l) => ({ ...l, qualityInspection: { by: by.scope.userId, at: new Date(clock).toISOString(), ok: true } })) }, 6); }
      if (further && until !== 'settled') {
        f = await step(id, who('dispatcher'), { type: 'approve' }, 5);
        if (until === 'declined') f = await step(id, who('charity'), { type: 'charityRespond', answer: 'decline' }, 9);
        else if (until !== 'approved') {
          f = await step(id, who('charity'), { type: 'charityRespond', answer: 'accept_all' }, 8);
          if (until !== 'accepted') f = await step(id, who('volunteer'), { type: 'claim', codeHash: '' }, 4);
          if (['picked', 'received', 'refused'].includes(until)) f = await step(id, who('volunteer'), { type: 'handover', code: offers.revealCode(f)!, counts: { ...f.charity!.quantities }, spoilage: [], packagingDamaged: false }, 25);
          if (until === 'received' || until === 'refused') f = await step(id, who('charity'), { type: 'receive', result: until === 'received' ? 'received' : 'rejected' }, 21);
        }
      }
      (out[key] ??= {})[f.status] = (out[key]![f.status] ?? 0) + 1;
    };
    for (let day = o.days ?? 13; day >= 1; day--) for (let i = 0; i < 1 + ((day * 5 + key.charCodeAt(0)) % 3); i++) {
      const [kind, until] = EARLIER[(day * 3 + i + key.charCodeAt(1)) % EARLIER.length]!;
      const date = localParts(new Date(o.now - day * 86_400_000).toISOString(), ZONE[key]).date;
      await one(kind, 12 + ((day * 7 + i * 11) % 30), until, Date.parse(zonedToUtc(date, 11 + i, 20, ZONE[key])));
    }
    // Far enough back that the longest run above has ended by now. At night nothing would pass the rules, so the last afternoon stands in.
    const start = o.now - 80 * 60_000, here = localParts(new Date(start).toISOString(), ZONE[key]), mins = here.hour * 60 + here.minute;
    const base = mins >= 390 && mins <= 1020 ? start : Date.parse(zonedToUtc(mins > 1020 ? here.date : localParts(new Date(start - 86_400_000).toISOString(), ZONE[key]).date, 15, 0, ZONE[key]));
    for (const [i, [kind, count, until]] of TODAY.entries()) await one(kind, count, until, base + i * 60_000);
  }
  return out;
}
