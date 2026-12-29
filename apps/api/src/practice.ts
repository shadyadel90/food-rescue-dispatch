import { randomUUID } from 'node:crypto';
import { Gateway, MemoryQuotaStore, MockProvider } from '@frd/ai';
import { withScope, type DbScope } from '@frd/db';
import type { Command, LineFacts, Offer, Role } from '@frd/domain';
import type { HandoverCodes, Log } from '@frd/platform';
import type { JoinService } from './join.ts';
import { NOBODY, OfferService, type Person, type Pools } from './service.ts';

/** How long a partner takes at least, and how long it leaves a step to a visitor who is there. */
export const SOONEST = 20_000;
const SPREAD = 41, VISITOR = 5 * 60_000, MOST_OPEN = 20;
const SAY: Record<string, string> = { EG: 'عندي حوالي 20 رغيف فينو سادة، ومتغلفين', US: 'About 20 plain bagels, wrapped' }, SAY_ELSE = 'About 20 plain rolls, wrapped';
const TURNS = "('IN_REVIEW', 'OFFERED', 'ACCEPTED', 'CLAIMED', 'PICKED_UP')";
type Crew = Partial<Record<Role, { id: string; place: string | null }>>;
interface Turn { role: Role; cmd: Command }

/** The made-up partners of a practice area. They send the ordinary commands through the ordinary service, so every rule and lock holds for them. Nothing here can pass a rule, and what the rules hold stays held. */
export class Practice {
  readonly #p: Pools; readonly #now: () => number; readonly #joining: JoinService; readonly #log: Log;
  /** For visitors too: what they write never goes to a paid reader, and never uses up the day of a real area. */
  readonly offers: OfferService;
  readonly #seen = new Map<string, number>(); readonly #left = new Set<string>(); #making = false; #quiet = 0;
  /** Set by each round. */
  next: number | null = null;
  constructor(o: { pools: Pools; codes: HandoverCodes; now: () => number; joining: JoinService; log: Log; saved: (at: number) => void }) {
    this.#p = o.pools; this.#now = o.now; this.#joining = o.joining; this.#log = o.log;
    const quota = new MemoryQuotaStore({ maxCallsPerDay: 1000, maxMicroUsdPerDay: 1e9 });
    this.offers = new OfferService({ pools: o.pools, codes: o.codes, now: o.now, gateway: new Gateway({ providers: [new MockProvider()], cache: null, clock: o.now, quota }), quotaFor: () => quota, saved: o.saved });
  }
  /** Somebody real is in this role now, so the partner waits longer for them. */
  saw(who: Pick<Person, 'scope'> & { role: string }): void { this.#seen.set(`${who.scope.tenantId} ${who.role}`, this.#now()); }
  #here(s: { tenantId: string }, role: Role): boolean { return this.#now() - (this.#seen.get(`${s.tenantId} ${role}`) ?? -Infinity) < VISITOR; }

  async #areas(): Promise<(DbScope & { code: string })[]> { return (await this.#p.timer.query<{ tenant_id: string; region_id: string; country_code: string; org_path: string; code: string }>('SELECT * FROM practice_areas()')).rows.map((a) => ({ tenantId: a.tenant_id, regionId: a.region_id, countryCode: a.country_code, orgPath: a.org_path, userId: NOBODY, code: a.code })); }
  async #crew(s: DbScope): Promise<Crew> { return Object.fromEntries((await withScope(this.#p.app, { ...s, userId: NOBODY }, (c) => c.query<{ id: string; role: Role; place: string | null }>('SELECT id, role, place_id AS place FROM people WHERE made_up AND closed_at IS NULL'))).rows.map((p) => [p.role, p])); }
  async partners(s: DbScope): Promise<string[]> { return Object.values(await this.#crew(s)).map((p) => p.id); }
  async #open(s: DbScope): Promise<Offer[]> { return (await withScope(this.#p.app, { ...s, userId: NOBODY }, (c) => c.query<{ state: Offer }>(`SELECT state FROM offers WHERE status IN ${TURNS} AND counted ORDER BY created_at LIMIT 200`))).rows.map((r) => r.state); }
  #as(s: DbScope, crew: Crew, role: Role): Person { return { role, scope: { ...s, userId: crew[role]!.id } }; }

  /** Whose turn it is, if it is a partner's. */
  #turn(o: Offer, crew: Crew): Turn | null {
    const mine = o.claim?.volunteerId === crew.volunteer?.id;
    switch (o.status) {
      case 'IN_REVIEW': return { role: 'dispatcher', cmd: { type: 'approve' } };
      case 'OFFERED': return { role: 'charity', cmd: { type: 'charityRespond', answer: 'accept_all' } };
      case 'ACCEPTED': return { role: 'volunteer', cmd: { type: 'claim', codeHash: '' } };
      case 'CLAIMED': return o.handover?.locked ? { role: 'dispatcher', cmd: { type: 'reissueCode', codeHash: '' } }
        // The donor reads the code out at the door, as a donor does for anybody.
        : mine ? { role: 'volunteer', cmd: { type: 'handover', code: this.offers.revealCode(o) ?? '', counts: { ...o.charity!.quantities }, spoilage: [], packagingDamaged: false } } : null;
      case 'PICKED_UP': return o.arrival ? { role: 'charity', cmd: { type: 'receive', result: 'received' } } : o.arrivalCode?.locked ? { role: 'dispatcher', cmd: { type: 'reissueArrivalCode', codeHash: '' } }
        : mine ? { role: 'volunteer', cmd: { type: 'arrive', code: this.offers.revealArrivalCode(o) ?? '' } } : null;
      default: return null;
    }
  }
  #dueAt(o: Offer, role: Role): number {
    const last = Date.parse(o.events.at(-1)?.at ?? o.capturedAt), spread = [...`${o.id}${o.events.length}`].reduce((n, x) => (n * 31 + x.charCodeAt(0)) % 9973, 7) % SPREAD;
    return last + (this.#here(o, role) ? VISITOR : SOONEST + spread * 1000);
  }
  /** Every step that a partner is due to take. Safe in several processes: the row lock and the workflow decide. */
  async round(): Promise<number> {
    let moved = 0, next = Infinity;
    if (this.#left.size > 1000) this.#left.clear();
    for (const s of await this.#areas()) {
      const crew = await this.#crew(s); moved += await this.#welcome(s, crew);
      for (const o of await this.#open(s)) {
        const t = this.#turn(o, crew), key = `${o.id} ${o.events.length}`; if (!t || !crew[t.role] || this.#left.has(key)) continue;
        const at = this.#dueAt(o, t.role); if (at > this.#now()) { next = Math.min(next, at); continue; }
        try {
          const r = await this.offers.command(this.#as(s, crew, t.role), o.id, t.cmd, o.factsVersion);
          if (r?.ok) { moved++; next = Math.min(next, this.#now() + SOONEST); } else { this.#left.add(key); this.#log('a practice partner was refused', { offer_id: o.id, command: t.cmd.type, reason: r?.error.code }); }
        } catch (error) { this.#left.add(key); this.#log('a practice partner failed', { offer_id: o.id, error }); }
      }
    }
    this.next = next === Infinity ? null : next;
    return moved;
  }
  /** The made-up admin approves whoever asks, through the ordinary approval: a volunteer still needs the training. */
  async #welcome(s: DbScope, crew: Crew): Promise<number> {
    const admin = this.#as(s, crew, 'admin'); let n = 0;
    for (const a of await this.#joining.list(admin)) {
      if (a.state !== 'waiting' || (a.wants === 'volunteer' && !a.trained)) continue;
      const place = a.wants === 'volunteer' ? null : crew[a.wants === 'source' ? 'donor' : 'charity']?.place;
      try { if (await this.#joining.decide(admin, a.id, { decision: 'approve', ...(place ? { placeId: place } : {}) })) n++; } catch (error) { this.#log('a practice request was not approved', { error }); }
    }
    return n;
  }
  /** After a form or a quiz, so that nobody waits. A form for a real area changes nothing here. */
  async welcome(area: string | { tenantId: string }): Promise<void> {
    for (const s of await this.#areas()) if (typeof area === 'string' ? s.code === area : s.tenantId === area.tenantId) await this.#welcome(s, await this.#crew(s));
  }
  /** Somebody who came to carry or to receive finds food: where there is none for them, the made-up donor offers some, with facts that are true by the real clock. */
  async fill(who: Person): Promise<void> {
    if ((who.role !== 'volunteer' && who.role !== 'charity') || this.#making || this.#now() < this.#quiet) return;
    this.#making = true;
    try {
      const s = who.scope, open = await this.#open(s);
      if (open.length >= MOST_OPEN || open.some((o) => !this.#left.has(`${o.id} ${o.events.length}`) && (who.role === 'charity' || !o.claim || o.claim.volunteerId === s.userId))) return;
      const donor = this.#as(s, await this.#crew(s), 'donor'), made = await this.offers.submit(donor, { clientKey: `practice-${randomUUID()}`, message: SAY[s.countryCode] ?? SAY_ELSE, photos: [] }); if (typeof made === 'string' || !made.offer) return;
      const lines = made.offer.draftLines.map((l): LineFacts => ({ ...l, unit: 'piece', quantity: 20, fillings: [], needsChilling: false, bakedAt: new Date(this.#now() - 3 * 3_600_000).toISOString(), allergens: ['gluten_wheat'], packaged: true, packagingDamaged: false, leftUnattended: false, servedBefore: false, homeMade: false, spoilage: [] }));
      const r = await this.offers.command(donor, made.offer.id, { type: 'confirmFacts', lines }, made.offer.factsVersion);
      // Close to midnight the charity shuts before the food could arrive. The rules say so, and it is tried again later.
      if (r?.offer.status !== 'IN_REVIEW') { this.#quiet = this.#now() + 10 * 60_000; await this.offers.command(donor, made.offer.id, { type: 'cancel' }); }
    } finally { this.#making = false; }
  }
  /** What the made-up donor or charity says out loud at the door. Null while a visitor has that part, because then it is theirs to say. */
  told(o: Offer): string | null { return o.status === 'CLAIMED' && !this.#here(o, 'donor') ? this.offers.revealCode(o) : o.status === 'PICKED_UP' && !this.#here(o, 'charity') ? this.offers.revealArrivalCode(o) : null; }
}
