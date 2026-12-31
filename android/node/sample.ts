import { Gateway, MemoryQuotaStore, MockProvider } from '@frd/ai';
import {
  applyCommand, canSee, CLOSED, COUNTRY_PROFILES, createOffer, describeResult, describeWarning, JUDGES, localParts, nextQuestions, planRun, reconcile, zonedToUtc,
  type Actor, type Command, type CommandContext, type Lang, type LineFacts, type Offer, type Role,
} from '@frd/domain';
import { parseCommand, parseOffer, takeSeen } from '../../apps/api/src/validate.ts';
import { PLACES } from '../../apps/demo/src/engine.ts';

/**
 * The API of `apps/api`, for the sample inside the Android app: the same reader, checks, workflow and rules, with memory in place of Postgres.
 * Nothing here decides anything about food. All people, places and offers are invented, and all of it is gone when the app closes.
 */
type Key = 'EG' | 'GB';
interface Person { id: string; name: string; role: Role }
interface Answer { status: number; body: unknown }
const CODES = new Map<string, string>(), ARRIVALS = new Map<string, string>(), TENANT = 'sample';
const PEOPLE: Person[] = [
  { id: 'donor', name: 'Sample donor', role: 'donor' }, { id: 'dispatcher', name: 'Sample dispatcher', role: 'dispatcher' }, { id: 'dispatcher2', name: 'Second dispatcher', role: 'dispatcher' },
  { id: 'charity', name: 'Sample charity', role: 'charity' }, { id: 'volunteer', name: 'Sample volunteer', role: 'volunteer' },
];
const fourDigits = () => String(1000 + Math.floor(Math.random() * 9000));
/** Who hears of a state, and in which words. The server writes such notes in the database. */
const NOTES: Partial<Record<Offer['status'], [Role, string]>> = { ON_HOLD: ['dispatcher', 'look'], IN_REVIEW: ['dispatcher', 'approve'], OFFERED: ['charity', 'answer'], PICKED_UP: ['charity', 'receive'], ACCEPTED: ['volunteer', 'run'], CLAIMED: ['donor', 'handover'] };
const said = (key: Key, en: string, ar: string) => (key === 'EG' ? ar : en);

export class SampleServer {
  readonly #key: Key; readonly #began: number; readonly #real: () => number; readonly #start: number; readonly #offers: Offer[] = []; readonly #read = new Set<string>(); #n = 0; #shift = 0;
  readonly #gateway = new Gateway({ providers: [new MockProvider()], cache: null, clock: () => this.#now(), quota: new MemoryQuotaStore({ maxCallsPerDay: 1000, maxMicroUsdPerDay: 1_000_000_000 }) });
  /** The sample day starts at 14:00 on the clock of the city, because at night every offer would be too late for the charity. */
  constructor(key: Key, real: () => number = Date.now) {
    this.#key = key; this.#real = real; this.#began = real();
    this.#start = Date.parse(zonedToUtc(localParts(new Date(this.#began).toISOString(), PLACES[key].timeZone).date, 14, 0, PLACES[key].timeZone));
  }
  #now(): number { return this.#start + this.#shift + (this.#real() - this.#began); }
  #iso(minutesAgo = 0): string { return new Date(this.#now() - minutesAgo * 60_000).toISOString(); }
  get #place() { const p = PLACES[this.#key], lang = this.#key === 'EG' ? 'ar' : 'en', two = (n: number) => String(n).padStart(2, '0'); return { timeZone: p.timeZone, donor: p.donor[lang], receiver: p.receiver[lang], closes: `${two(p.receiver.closesHour)}:${two(p.receiver.closesMinute)}`, ...planRun(this.#iso(), p.donor, p.receiver) }; }

  #context(o: Offer, seen?: number): CommandContext {
    const p = PLACES[this.#key], now = this.#iso(), plan = planRun(now, p.donor, p.receiver), pickupAt = o.status === 'CLAIMED' ? now : plan.pickupAt;
    return { now, plan: { pickupAt, dropoffAt: new Date(Date.parse(pickupAt) + Date.parse(plan.dropoffAt) - Date.parse(plan.pickupAt)).toISOString(), receiverClosesAt: zonedToUtc(localParts(now, p.timeZone).date, p.receiver.closesHour, p.receiver.closesMinute, p.timeZone) }, receiver: { id: 'receiver', nonprofit: true }, verifyCode: (code) => code === CODES.get(o.id), verifyArrival: (code) => code === ARRIVALS.get(o.id), ...(seen === undefined ? {} : { seen }) };
  }
  #run(id: string, cmd: Command, actor: Actor, seen?: number) {
    const i = this.#offers.findIndex((o) => o.id === id), before = this.#offers[i]!;
    if (cmd.type === 'claim' || cmd.type === 'reissueCode') CODES.set(id, fourDigits());
    // As on the server, the second code is never the first one.
    if (cmd.type === 'handover' || cmd.type === 'reissueArrivalCode') { let c = fourDigits(); while (c === CODES.get(id)) c = fourDigits(); ARRIVALS.set(id, c); }
    const r = applyCommand(before, cmd.type === 'handover' ? { ...cmd, arrivalHash: 'sample' } : cmd, actor, this.#context(before, seen));
    this.#offers[i] = r.offer; return r;
  }
  async #submit(clientKey: string, message: string): Promise<Offer | null> {
    const old = this.#offers.find((o) => o.clientKey === clientKey); if (old) return old;
    const p = PLACES[this.#key], scope = { tenantId: TENANT, regionId: this.#key, countryCode: this.#key }, id = `sample-${++this.#n}`, capturedAt = this.#iso();
    const r = await this.#gateway.extract({ message, photos: [], locale: COUNTRY_PROFILES[this.#key]!.defaultLocale }, scope);
    if (r.ok && r.extraction.intent === 'not_offer') return null;
    this.#offers.unshift(createOffer({ id, clientKey, ...scope, orgPath: this.#key.toLowerCase(), donorId: 'donor', receiverId: 'receiver', timeZone: p.timeZone, capturedAt, pickupWindowEnd: null }));
    if (!r.ok) return this.#run(id, { type: 'extractionFailed', reason: r.reason }, { kind: 'system', name: 'intake' }).offer;
    const draft = reconcile(r.extraction, [], { capturedAt, timeZone: p.timeZone, countryCode: this.#key });
    const lost = r.unsupported.map((u) => ({ code: 'unsupported_evidence' as const, lineId: u.line === null ? null : `l${u.line + 1}`, params: { field: u.field } }));
    return this.#run(id, { type: 'recordExtraction', lines: draft.lines, warnings: [...draft.warnings, ...lost], questions: nextQuestions(draft).length, pickupWindowEnd: draft.pickupWindowEnd, orders: r.extraction.suspectedInstructions }, r.provider).offer;
  }

  /** A few offers, each moved by the real workflow, so that every role finds something to do. */
  async seed(): Promise<this> {
    const as = (id: string): Actor => { const p = PEOPLE.find((x) => x.id === id)!; return { kind: 'human', userId: p.id, role: p.role }; };
    const go = (o: Offer, who: string, cmd: Command): Offer => { const r = this.#run(o.id, cmd, as(who)); if (!r.ok) throw new Error(`${cmd.type}: ${r.error.code}`); return r.offer; };
    const state = async (en: string, ar: string, facts: Partial<LineFacts>, minutesAgo: number): Promise<Offer> => {
      this.#shift = -minutesAgo * 60_000;
      const o = (await this.#submit(`seed-${this.#n}`, said(this.#key, en, ar)))!, usual = { packaged: true, packagingDamaged: false, leftUnattended: false, servedBefore: false, homeMade: false, spoilage: [], needsChilling: false, allergens: ['gluten_wheat'], ...facts };
      return go(o, 'donor', { type: 'confirmFacts', lines: o.draftLines.map((l) => ({ ...l, ...Object.fromEntries(Object.entries(usual).filter(([k]) => k in facts || (l[k as keyof LineFacts] ?? null) === null)) }) as LineFacts) });
    };
    const bread = (n: number) => [`${n} plain loaves, baked at 6 this morning, wrapped`, `عندي ${n} رغيف فينو سادة، مخبوزين النهارده الساعة ستة الصبح ومتغلفين`] as const;
    const soup = (at: number): Partial<LineFacts> => ({ allergens: ['celery'], keptAs: 'hot', tempC: 72, tempAt: new Date(this.#now() - (at + 5) * 60_000).toISOString(), minutesOut: 0, bakedAt: new Date(this.#now() - (at + 90) * 60_000).toISOString() });
    let o = await state(...bread(34), {}, 170);
    o = go(o, 'dispatcher', { type: 'approve' }); o = go(o, 'charity', { type: 'charityRespond', answer: 'accept_all' }); o = go(o, 'volunteer', { type: 'claim', codeHash: '' });
    o = go(o, 'volunteer', { type: 'handover', code: CODES.get(o.id)!, counts: { ...o.charity!.quantities }, spoilage: [], packagingDamaged: false }); go(o, 'charity', { type: 'receive', result: 'received' });
    o = await state(...bread(16), {}, 60); o = go(o, 'dispatcher', { type: 'approve' }); go(o, 'charity', { type: 'charityRespond', answer: 'accept_all' });
    this.#shift = 0; const hot = soup(45);
    o = await state('We have 20 boxes of lentil soup, cooked today, sealed, kept hot', 'عندي ٢٠ علبة كشري مطبوخين النهارده، متغلفين وسخنين', hot, 45);
    if (o.status === 'ON_HOLD') o = go(o, 'dispatcher2', { type: 'confirmFacts', lines: o.lines.map((l) => ({ ...l, review: { by: 'dispatcher2', at: this.#iso(), ok: true } })) });
    go(o, 'dispatcher', { type: 'approve' });
    this.#shift = 0; await state('We have 14 boxes of curry, cooked today, sealed, kept hot', 'عندي ١٤ علبة وجبات سخنة، مطبوخين النهارده ومتغلفين', soup(30), 30);
    this.#shift = 0; await state('8 cream cakes, sealed, in the fridge', 'عندي ٨ قطع جاتوه متغلفين وفي التلاجة', { allergens: ['gluten_wheat', 'milk', 'egg'], keptAs: 'chilled', tempC: 5, tempAt: this.#iso(25), minutesOut: 0, bakedAt: this.#iso(300), printedDate: null }, 20);
    this.#shift = 0; return this;
  }

  /** One note for each offer that waits for this person now. It goes away when the offer moves on. */
  #inbox(me: Person) {
    const notes = this.#offers.filter((o) => NOTES[o.status]?.[0] === me.role && canSee(o, me.role, me.id)).map((o) => { const e = o.events.at(-1)!, id = `${o.id.slice('sample-'.length)}${String(e.seq).padStart(3, '0')}`; return { id, kind: NOTES[o.status]![1], offer: o.id, request: null, at: e.at, read: this.#read.has(`${me.id}:${id}`) }; }).sort((a, b) => (a.at < b.at ? 1 : -1));
    return { unread: notes.filter((n) => !n.read).length, notes };
  }
  /** One request, with the paths and the answers of the API. */
  async handle(method: string, url: string, token: string | null, body: unknown): Promise<Answer> {
    const [path = '', search = ''] = url.replace(/^\//, '').split('?'), q = new Map(search.split('&').map((x) => x.split('=').map(decodeURIComponent) as [string, string]));
    const lang: Lang = q.get('lang') === 'ar' ? 'ar' : 'en', ok = (x: unknown, status = 200): Answer => ({ status, body: x }), no = (status: number, error: string, more = {}): Answer => ({ status, body: { error, ...more } });
    if (method === 'POST' && path === 'v1/sessions') { const login = (body as { login?: string }).login ?? ''; return PEOPLE.some((p) => p.id === login) ? ok({ token: login }, 201) : no(401, 'sign_in_failed'); }
    const me = PEOPLE.find((p) => p.id === token); if (!me) return no(401, 'sign_in_needed');
    const mine = this.#offers.filter((o) => canSee(o, me.role, me.id)), send = (o: Offer) => ({ ...o, place: this.#place, says: { results: o.ruleReport?.results.map((r) => describeResult(r, lang)) ?? [], warnings: o.warnings.map((w) => describeWarning(w, lang)) } });
    if (path === 'v1/me') return ok({ ...me, country: this.#key, branch: this.#key.toLowerCase(), mustChange: false, now: this.#iso(), place: this.#place, parties: { donor: this.#place.donor, receiver: this.#place.receiver }, reader: 'offline' });
    if (path === 'v1/offers' && method === 'GET') return ok({ offers: mine.filter((o) => CLOSED.includes(o.status) === (q.get('state') === 'closed')).map((o) => ({ ...o, events: [] })), next: null, now: this.#iso() });
    if (path === 'v1/offers') { if (me.role !== 'donor') return no(403, 'role_not_permitted'); const input = parseOffer(body); if (!input) return no(400, 'not_valid'); const offer = await this.#submit(input.clientKey, input.message); return ok({ created: true, offer: offer && send(offer) }, 201); }
    if (path === 'v1/totals') { const day = localParts(this.#iso(), this.#place.timeZone).date, by = new Map<string, number>(); for (const o of this.#offers) by.set(o.status, (by.get(o.status) ?? 0) + 1); return ok({ totals: [...by].map(([status, n]) => ({ day, status, n })) }); }
    if (path === 'v1/inbox' && method === 'GET') return ok(this.#inbox(me));
    if (path === 'v1/inbox/read') { const ids = (body as { ids?: unknown } | null)?.ids; if (!Array.isArray(ids) || ids.length === 0) return no(400, 'not_valid'); for (const id of ids) this.#read.add(`${me.id}:${String(id)}`); return ok(this.#inbox(me)); }
    const [, , id, what] = path.split('/'), offer = mine.find((o) => o.id === id); if (!offer) return no(404, 'not_found');
    if (what === undefined) return ok({ offer: send(offer) });
    if (what === 'handover-code') return me.role === 'donor' && offer.status === 'CLAIMED' && !offer.handover?.locked ? ok({ code: CODES.get(offer.id) }) : no(404, 'not_found');
    if (what === 'arrival-code') return me.role === 'charity' && offer.status === 'PICKED_UP' && !offer.arrival && !offer.arrivalCode?.locked ? ok({ code: ARRIVALS.get(offer.id) }) : no(404, 'not_found');
    const { seen, rest } = takeSeen(body), cmd = parseCommand(rest, { userId: me.id, role: me.role, at: this.#iso() }); if (!cmd) return no(400, 'not_valid');
    if (seen === undefined && JUDGES.includes(cmd.type)) return no(400, 'not_valid');
    const r = this.#run(offer.id, cmd, { kind: 'human', userId: me.id, role: me.role }, seen);
    return r.ok ? ok({ offer: send(r.offer) }) : no(409, r.error.code, { detail: r.error.detail ?? {}, offer: send(r.offer) });
  }
}

/** What the app calls. Answers go back through the bridge, as JSON text. */
declare const Bridge: { answer(id: string, json: string): void } | undefined;
const servers = new Map<Key, Promise<SampleServer>>();
Object.assign(globalThis, { sample: (id: string, key: Key, method: string, url: string, token: string | null, body: string | null) => {
  if (!servers.has(key)) servers.set(key, new SampleServer(key).seed());
  servers.get(key)!.then((s) => s.handle(method, url, token, body === null ? undefined : JSON.parse(body))).then((a) => Bridge!.answer(id, JSON.stringify(a)), (e: unknown) => Bridge!.answer(id, JSON.stringify({ status: 500, body: { error: 'other', why: String(e) } })));
} });
