import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { fits, type Booking, type ExtractResult, type ExtractionInput, type QuotaStore, type QuotaUsage, type Scope } from '@frd/ai';
import { addDays, applyCommand, canSee, CLOSED, COUNTRY_PROFILES, createOffer, dueNext, haversineMeters, lateWarnings, localParts, nextQuestions, packForCountry, planRun, rankDestinations, reconcile, zonedToUtc, type Actor, type Command, type CommandContext, type CommandError, type Destination, type FoodKind, type Misfit, type Offer, type PhotoObservation, type PlaceType, type Role, type Status } from '@frd/domain';
import { withScope, type Client, type DbScope } from '@frd/db';
import type { HandoverCodes } from '@frd/platform';

export interface Pools { app: Pool; rules: Pool; ai: Pool; timer: Pool }
export interface Person { scope: DbScope; role: Role; /** Goes up when the account, role or password changes. */ session?: string }
/** The account was closed or changed while the request was on its way. */
export class SignedOutError extends Error {}
export interface Place { timeZone: string; donor: string; receiver: string; closes: string | null; pickupAt: string; dropoffAt: string; meters: number;
  /** Only in an area with several destinations: what kind of place it is. */
  several?: { type: PlaceType } }
/** A place that a dispatcher can pick, and what speaks against it. */
export interface Choice { id: string; name: string; type: PlaceType; meters: number; dropoffAt: string; closes: string | null; misfits: Misfit[]; current: boolean }
export type Extractor = { extract(i: ExtractionInput, s: Scope, q: QuotaStore): Promise<ExtractResult> };
const scopeValues = (s: DbScope) => [s.tenantId, s.regionId, s.countryCode];

/** Counts the day's calls and spend from the cost rows, so the cap survives a restart. */
export class PgQuotaStore implements QuotaStore {
  readonly #pool: Pool; readonly #scope: DbScope; readonly #limits; readonly #simulated: () => boolean;
  constructor(pool: Pool, scope: DbScope, limits: { maxCallsPerDay: number; maxMicroUsdPerDay: number }, simulated: () => boolean) { this.#pool = pool; this.#scope = scope; this.#limits = limits; this.#simulated = simulated; }
  async usage(_tenant: string, day: string) { return withScope(this.#pool, this.#scope, (c) => this.#sum(c, day)); }
  async #sum(c: Client, day: string): Promise<QuotaUsage> { const r = await c.query<{ calls: number; micro: string }>('SELECT count(*)::int AS calls, coalesce(sum(micro_usd), 0)::text AS micro FROM llm_costs WHERE day = $1', [day]); return { calls: r.rows[0]!.calls, microUsd: Number(r.rows[0]!.micro) }; }
  /** The lock makes bookings of one tenant and region take turns. It is held for two short queries, never during a call. */
  book(_tenant: string, day: string, worst: number): Promise<Booking> {
    return withScope(this.#pool, this.#scope, async (c) => {
      await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`quota|${this.#scope.tenantId}|${this.#scope.regionId}|${day}`]);
      const used = await this.#sum(c, day), ok = fits(used, this.#limits, worst);
      const id = ok ? (await c.query<{ id: string }>('INSERT INTO llm_costs (tenant_id, region_id, country_code, day, micro_usd, simulated) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id', [...scopeValues(this.#scope), day, worst, this.#simulated()])).rows[0]!.id : null;
      return { ok, used, limits: this.#limits, settle: async (cost) => { await withScope(this.#pool, this.#scope, (x) => x.query('UPDATE llm_costs SET micro_usd = $2 WHERE id = $1', [id, cost])); } };
    });
  }
}

const arrivalKey = (id: string) => `arrival:${id}`;
export const NOBODY = '00000000-0000-0000-0000-000000000000';
export interface AuditEntry { seq: number; at: string; action: string; actorKind: string; actorRole: string | null; actorId: string | null; delta: Record<string, unknown>; hash: string }
interface Party { id: string; name: string; kind: 'donor' | 'receiver'; type: PlaceType | null; lat: number; lng: number; nonprofit: boolean | null; accepts: FoodKind[]; opens: string | null; closes: string | null; closed: boolean; path: string }
interface Site { time_zone: string; path: string; /** The place that the person belongs to. */ own: Party | null; donor: Party | null; receiver: Party | null; sources: Party[]; receivers: Party[] }
/** Written into the query, not sent beside it: Postgres can only see that the small index of open offers fits when the states stand there. */
const SHUT = CLOSED.map((s) => `'${s}'`).join(', ');
/** Row security already keeps other places out. Said again here for the long list, so that Postgres walks the index of the place and not the whole area. */
const OWN: Partial<Record<Role, string>> = { donor: 'AND source_id = (SELECT own_place_id()) ', charity: 'AND destination_id = (SELECT own_place_id()) ' };
export type Outcome = { ok: true; offer: Offer } | { ok: false; offer: Offer; error: CommandError };

export class OfferService {
  readonly #p: Pools; readonly #codes: HandoverCodes; readonly #now: () => number; readonly #gateway: Extractor; readonly #quotaFor: (s: DbScope) => QuotaStore; readonly #stuck = new Map<string, number>(); readonly #reading = new Set<string>(); readonly #saved: (at: number) => void;
  constructor(o: { pools: Pools; codes: HandoverCodes; now: () => number; gateway: Extractor; quotaFor: (s: DbScope) => QuotaStore; /** Hears when a saved offer is due, once it is saved. */ saved?: (at: number) => void }) { this.#saved = o.saved ?? (() => {}); this.#p = o.pools; this.#codes = o.codes; this.#now = o.now; this.#gateway = o.gateway; this.#quotaFor = o.quotaFor; }

  async get(who: Person, id: string): Promise<Offer | null> { return withScope(this.#p.app, who.scope, async (c) => (await c.query<{ state: Offer }>('SELECT state FROM offers WHERE id = $1', [id])).rows[0]?.state ?? null); }

  /** Newest first. The page after this one starts at `next`. Events stay out, because a list does not show them. */
  async list(who: Person, open: boolean, before: string | null, limit = 50): Promise<{ offers: Offer[]; next: string | null }> {
    const [at, id] = before?.split('_') ?? [], own = who.role === 'volunteer' ? (open ? "AND (status = 'ACCEPTED' OR volunteer_id = $4)" : 'AND volunteer_id = $4') : `${who.role === 'charity' ? 'AND approved ' : ''}${open ? '' : OWN[who.role] ?? ''}AND $4::text IS NOT NULL`;
    const rows = await withScope(this.#p.app, who.scope, async (c) => {
      // Behind row security Postgres guesses that almost nothing passes the branch check, so it would read the whole area and sort it. This makes it walk the index and stop at the page.
      await c.query('SET LOCAL enable_sort = off');
      return (await c.query<{ state: Offer; created_at: Date }>(`SELECT state || '{"events": []}' AS state, created_at FROM offers WHERE status ${open ? 'NOT ' : ''}IN (${SHUT}) AND counted AND (created_at, id) < ($1, $2) ${own} ORDER BY created_at DESC, id DESC LIMIT $3`, [at ?? 'infinity', id ?? 'ffffffff-ffff-ffff-ffff-ffffffffffff', limit + 1, who.scope.userId])).rows;
    });
    const page = rows.slice(0, limit), last = page.at(-1);
    return { offers: page.map((x) => x.state).filter((o) => canSee(o, who.role, who.scope.userId)), next: rows.length > limit && last ? `${last.created_at.toISOString()}_${last.state.id}` : null };
  }
  /** How many offers of each day ended in which way, by the days of the city. */
  async totals(who: Person, days: number): Promise<{ day: string; status: Status; n: number }[]> {
    return withScope(this.#p.app, who.scope, async (c) => {
      const zone = (await this.#site(c, who.scope.userId)).time_zone, from = zonedToUtc(addDays(localParts(this.#iso(), zone).date, 1 - days), 0, 0, zone);
      return (await c.query<{ day: string; status: Status; n: number }>(`SELECT to_char(created_at AT TIME ZONE $1, 'YYYY-MM-DD') AS day, status, count(*)::int AS n FROM offers WHERE created_at >= $2 AND counted GROUP BY 1, 2 ORDER BY 1, 2`, [zone, from])).rows;
    });
  }
  /** Every line of every offer in those days, for a spreadsheet. One offer over the limit means that there are more. Codes and numbers only, no names. */
  async export(who: Person, days: number, max = 20_000): Promise<{ timeZone: string; offers: Offer[] }> {
    return withScope(this.#p.app, who.scope, async (c) => {
      const zone = (await this.#site(c, who.scope.userId)).time_zone, from = zonedToUtc(addDays(localParts(this.#iso(), zone).date, 1 - days), 0, 0, zone);
      return { timeZone: zone, offers: (await c.query<{ state: Offer }>(`SELECT state FROM offers WHERE created_at >= $1 AND counted ORDER BY created_at, id LIMIT $2`, [from, max + 1])).rows.map((r) => r.state) };
    });
  }
  /** Names for the dockets. An admin can see offers of several branches. */
  async parties(who: Person): Promise<Record<string, string>> { return withScope(this.#p.app, who.scope, async (c) => Object.fromEntries((await c.query<{ id: string; name: string }>('SELECT id, name FROM parties')).rows.map((r) => [r.id, r.name]))); }
  /** The source and the destination of an offer, or of the person's own area. An offer that has no destination yet has an empty name. */
  async place(who: Person, o?: Offer): Promise<Place> {
    const s = await withScope(this.#p.app, who.scope, (c) => this.#site(c, who.scope.userId, o)), from = s.donor ?? s.receiver ?? { lat: 0, lng: 0 }, to = s.receiver ?? from;
    return { timeZone: s.time_zone, donor: s.donor?.name ?? '', receiver: s.receiver?.name ?? '', closes: s.receiver?.closes ?? null, ...planRun(this.#iso(), from, to), ...(s.receivers.filter((x) => !x.closed).length > 1 ? { several: { type: s.receiver?.type ?? 'charity' } } : {}) };
  }
  /** A donor or charity person without a place sees nothing, so the screen has to say who can help. */
  async hasPlace(who: Person): Promise<boolean> {
    if (who.role !== 'donor' && who.role !== 'charity') return true;
    return withScope(this.#p.app, who.scope, async (c) => (await c.query<{ ok: boolean }>('SELECT own_place_id() IS NOT NULL AS ok')).rows[0]!.ok);
  }
  /** Every open destination of the area, best first, for the dispatcher who wants another one. */
  async destinations(who: Person, o: Offer): Promise<Choice[]> {
    const s = await withScope(this.#p.app, who.scope, (c) => this.#site(c, who.scope.userId, o)), at = new Map(s.receivers.map((x) => [x.id, x]));
    return rankDestinations(o, this.#trips(s, o), packForCountry(o.countryCode)).map(({ to, misfits }) => { const p = at.get(to.id)!; return { id: p.id, name: p.name, type: p.type ?? 'charity', meters: to.meters, dropoffAt: to.dropoffAt, closes: p.closes, misfits, current: p.id === o.receiverId }; });
  }
  /** How many people the food reached. A number and nothing else. */
  async served(who: Person, id: string): Promise<number | null> { return withScope(this.#p.app, who.scope, async (c) => (await c.query<{ people: number }>('SELECT people FROM served WHERE offer_id = $1 ORDER BY id DESC LIMIT 1', [id])).rows[0]?.people ?? null); }
  async countServed(who: Person, id: string, people: number): Promise<void> { await withScope(this.#p.app, who.scope, async (c) => { await this.#stillIn(c, who); await c.query('INSERT INTO served (offer_id, tenant_id, region_id, country_code, people, by, at) VALUES ($1,$2,$3,$4,$5,$6,$7)', [id, ...scopeValues(who.scope), people, who.scope.userId, this.#iso()]); }); }

  async submit(who: Person, input: { clientKey: string; message: string; photos: PhotoObservation[] }): Promise<{ created: boolean; offer: Offer | null; trace: ExtractResult['trace'] | null } | 'no_branch' | 'no_place'> {
    const s = who.scope, capturedAt = this.#iso();
    const first = await withScope(this.#p.app, s, async (c) => {
      await this.#stillIn(c, who);
      const site = await this.#site(c, s.userId); if (site.path !== s.orgPath && !(who.role === 'donor' && !site.own)) return 'no_branch' as const; // an offer belongs to one branch, and this person works above the branches
      // The food comes from the place of whoever writes. A dispatcher has none, so this works for them only where there is one source.
      const from = who.role === 'donor' ? site.own : site.sources.length === 1 ? site.sources[0]! : null; if (!from || from.closed) return 'no_place' as const;
      const o = createOffer({ id: randomUUID(), clientKey: input.clientKey, tenantId: s.tenantId, regionId: s.regionId, countryCode: s.countryCode, orgPath: s.orgPath, donorId: from.id, receiverId: site.receivers.length === 1 ? site.receivers[0]!.id : null, timeZone: site.time_zone, capturedAt, pickupWindowEnd: null });
      const r = await c.query('INSERT INTO offers (id, tenant_id, region_id, country_code, org_path, client_key, status, state, due_at, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (tenant_id, client_key) DO NOTHING', [o.id, ...scopeValues(s), s.orgPath, o.clientKey, o.status, o, dueNext(o)?.at ?? null, capturedAt]);
      if (r.rowCount === 1) return { created: true, offer: o };
      return { created: false, offer: (await c.query<{ state: Offer }>('SELECT state FROM offers WHERE client_key = $1', [input.clientKey])).rows[0]?.state ?? null };
    });
    if (typeof first === 'string') return first;
    if (first.created) this.#tell(first.offer);
    // An offer that is still empty lost its reader half way, for example to a restart. The same message sent again is read again.
    if (!first.offer || (!first.created && (first.offer.status !== 'CAPTURED' || this.#reading.has(first.offer.id)))) return { ...first, trace: null };
    this.#reading.add(first.offer.id);
    try { return { ...(await this.#read(s, first.offer, input)), created: first.created }; }
    catch (e) { await this.#run(s, first.offer.id, { type: 'extractionFailed', reason: 'reader_error' }, { kind: 'system', name: 'intake' }).catch(() => {}); throw e; } finally { this.#reading.delete(first.offer.id); }
  }
  async #read(s: DbScope, o: Offer, input: { message: string; photos: PhotoObservation[] }): Promise<{ offer: Offer | null; trace: ExtractResult['trace'] }> {
    const id = o.id, capturedAt = o.capturedAt;
    const r = await this.#gateway.extract({ message: input.message, photos: input.photos, locale: COUNTRY_PROFILES[s.countryCode]!.defaultLocale }, s, this.#quotaFor(s));
    await withScope(this.#p.ai, s, (c) => c.query('INSERT INTO extractions (offer_id, tenant_id, region_id, country_code, mode, prompt_version, extraction, trace) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)', [id, ...scopeValues(s), r.trace.mode, r.trace.promptVersion, r.ok ? r.extraction : null, r.trace]));
    if (!r.ok) return { offer: (await this.#run(s, id, { type: 'extractionFailed', reason: r.reason }, { kind: 'system', name: 'intake' }))!.offer, trace: r.trace };
    if (r.extraction.intent === 'not_offer') { await this.#run(s, id, { type: 'expire', notOffer: true }, { kind: 'system', name: 'intake' }); return { offer: null, trace: r.trace }; }

    const draft = reconcile(r.extraction, input.photos, { capturedAt, timeZone: o.timeZone, countryCode: s.countryCode });
    const warnings = [...draft.warnings, ...r.unsupported.map((u) => ({ code: 'unsupported_evidence' as const, lineId: u.line === null ? null : `l${u.line + 1}`, params: { field: u.field } }))];
    const done = await this.#run(s, id, { type: 'recordExtraction', lines: draft.lines, warnings, questions: nextQuestions(draft).length, pickupWindowEnd: draft.pickupWindowEnd, orders: r.extraction.suspectedInstructions }, r.provider);
    if (done!.ok || !done!.offer.confirmedBy) return { offer: done!.offer, trace: r.trace };
    // Somebody stated the facts first. The reading is no longer a draft, but what it saw still counts.
    let offer = done!.offer;
    for (const w of lateWarnings(offer, { lines: draft.lines, warnings })) offer = (await this.#run(s, id, w, { kind: 'system', name: 'intake' }))!.offer;
    return { offer, trace: r.trace };
  }

  command(who: Person, id: string, cmd: Command, seen?: number): Promise<Outcome | null> {
    const c = cmd.type === 'claim' || cmd.type === 'reissueCode' ? { ...cmd, codeHash: this.#codes.issue(id).hash } : cmd.type === 'handover' ? { ...cmd, arrivalHash: this.#secondCode(id, cmd.code) } : cmd.type === 'reissueArrivalCode' ? { ...cmd, codeHash: this.#secondCode(id) } : cmd;
    return this.#run(who.scope, id, c, { kind: 'human', userId: who.scope.userId, role: who.role }, who, seen);
  }
  /** Expires offers that are over, frees runs that nobody picked up, and deletes readings and notes after 30 days. Safe to run in several processes: the row lock and the workflow decide again. */
  async sweep(onError: (offerId: string, error: unknown) => void = () => {}, limit = 100): Promise<number> {
    const due = (await this.#p.timer.query<{ id: string; tenant_id: string; region_id: string; country_code: string; org_path: string }>('SELECT id, tenant_id, region_id, country_code, org_path::text FROM offers WHERE due_at <= $1 AND id <> ALL($3::uuid[]) ORDER BY due_at LIMIT $2', [this.#iso(), limit, [...this.#stuck].filter(([, until]) => until > this.#now()).map(([id]) => id)])).rows;
    let moved = 0;
    for (const d of due) {
      const s = { tenantId: d.tenant_id, regionId: d.region_id, countryCode: d.country_code, orgPath: d.org_path, userId: NOBODY };
      // One offer that cannot be moved must not hold up the rest, so it is reported and left alone for an hour.
      try {
        const o = await this.get({ scope: s, role: 'admin' }, d.id), next = o && dueNext(o);
        if (next && Date.parse(next.at) <= this.#now()) { if ((await this.#run(s, d.id, { type: next.command }, { kind: 'system', name: 'timer' }))?.ok) moved++; }
        else await withScope(this.#p.app, s, (c) => c.query('UPDATE offers SET due_at = $2 WHERE id = $1 AND due_at <= $3', [d.id, next?.at ?? null, this.#iso()]));
      } catch (e) { this.#stuck.set(d.id, this.#now() + 3_600_000); onError(d.id, e); }
    }
    await this.#p.timer.query('SELECT delete_old_readings(), delete_old_notes()'); // last, so that the food never waits for it
    return moved;
  }

  /** When the next offer is due. One that could not be moved counts again when its hour is over. */
  async nextDue(): Promise<number | null> {
    const stuck = [...this.#stuck].filter(([, until]) => until > this.#now()), at = (await this.#p.timer.query<{ at: Date | null }>('SELECT min(due_at) AS at FROM offers WHERE due_at IS NOT NULL AND id <> ALL($1::uuid[])', [stuck.map(([id]) => id)])).rows[0]!.at;
    const all = [...(at ? [at.getTime()] : []), ...stuck.map(([, until]) => until)];
    return all.length > 0 ? Math.min(...all) : null;
  }

  /** An attempt that was refused leaves the offer as it is, so it needs its own entry. Codes only, never what was sent. */
  refused(who: Person, id: string, command: string, reason: string): Promise<unknown> { return withScope(this.#p.app, who.scope, (c) => c.query('SELECT audit_refusal($1, $2, $3, $4)', [id, who.role, command, reason])); }
  audit(who: Person, id: string): Promise<AuditEntry[]> {
    return withScope(this.#p.app, who.scope, async (c) => (await c.query<AuditEntry>('SELECT seq::int, at, action, actor_kind AS "actorKind", actor_role AS "actorRole", actor_id AS "actorId", delta, hash FROM audit_log WHERE offer_id = $1 ORDER BY seq', [id])).rows);
  }
  /** The arrival code has a key of its own, and is never the four digits that the volunteer has just typed at the first door. */
  #secondCode(id: string, first?: string): string { for (;;) { const c = this.#codes.issue(arrivalKey(id)); if (c.code !== first) return c.hash; } } // one try in ten thousand is made again
  /** For the destination only, until the volunteer has typed it. */
  revealArrivalCode(o: Offer): string | null { return o.status === 'PICKED_UP' && o.arrivalCode && !o.arrival ? this.#codes.reveal(arrivalKey(o.id), o.arrivalCode.hash) : null; }
  revealCode(o: Offer): string | null { return o.status === 'CLAIMED' && o.handover ? this.#codes.reveal(o.id, o.handover.codeHash) : null; }

  /** One lock, one decision, one save. The rule result is stored by its own database role before the offer may move. */
  async #run(s: DbScope, id: string, cmd: Command, actor: Actor, who?: Person, seen?: number): Promise<Outcome | null> {
    const done = await withScope(this.#p.app, s, async (c) => {
      if (who) await this.#stillIn(c, who);
      const row = (await c.query<{ state: Offer }>('SELECT state FROM offers WHERE id = $1 FOR NO KEY UPDATE', [id])).rows[0];
      if (!row) return null;
      const before = row.state, r = applyCommand(before, cmd, actor, { ...(await this.#context(c, s, before)), ...(seen === undefined ? {} : { seen }) }), o = r.offer;
      if (o === before) return r;
      if (o.factsVersion !== before.factsVersion) await withScope(this.#p.rules, s, (x) => x.query('INSERT INTO rule_results (offer_id, tenant_id, region_id, country_code, facts_version, facts, decision, report, pack_id, pack_version, destination_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)', [id, ...scopeValues(s), o.factsVersion, JSON.stringify(o.lines), o.ruleReport!.decision, o.ruleReport, o.ruleReport!.packId, o.ruleReport!.packVersion, o.receiverId]));
      if (o.approval && o.approval.factsVersion === o.factsVersion && before.approval === null) await c.query('INSERT INTO approvals (offer_id, tenant_id, region_id, country_code, facts_version, dispatcher_id, destination_id) VALUES ($1,$2,$3,$4,$5,$6,$7)', [id, ...scopeValues(s), o.factsVersion, o.approval.dispatcherId, o.receiverId]);
      if (o.arrival && !before.arrival) await withScope(this.#p.rules, s, (x) => x.query('INSERT INTO arrival_results (offer_id, tenant_id, region_id, country_code, picked_up_at, arrived_at, report) VALUES ($1,$2,$3,$4,$5,$6,$7)', [id, ...scopeValues(s), o.handover!.at, o.arrival!.at, o.arrival!.report]));
      // The history first, while the offer still belongs to whoever acts. Postgres looks at both when the transaction ends.
      for (const e of o.events.slice(before.events.length)) await c.query('INSERT INTO offer_events (offer_id, seq, tenant_id, region_id, country_code, at, type, from_status, to_status, actor_kind, actor, attribution, detail) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)', [id, e.seq, ...scopeValues(s), e.at, e.type, e.from, e.to, e.actor.kind, e.actor, e.attribution, e.detail]);
      // A charity that says no hands the offer on, and row security lets nobody write a row that is no longer theirs. So the service itself saves this one row, after the workflow has decided it. The event above names the person.
      if (who?.role === 'charity' && o.receiverId !== before.receiverId) await c.query("SELECT set_config('app.user_id', $1, true)", [NOBODY]);
      await c.query('UPDATE offers SET status = $2, facts_version = $3, state = $4, due_at = $5 WHERE id = $1', [id, o.status, o.factsVersion, o, dueNext(o)?.at ?? null]);
      return r;
    });
    if (done) this.#tell(done.offer);
    return done;
  }
  #tell(o: Offer | null): void { const next = o && dueNext(o); if (next) this.#saved(Date.parse(next.at)); }
  /** The first check was before the request had fully arrived. This one is in the transaction that writes. */
  async #stillIn(c: Client, who: Person): Promise<void> {
    if (who.session !== undefined && (await c.query('SELECT 1 FROM people WHERE id = $1 AND closed_at IS NULL AND anonymized_at IS NULL AND session_no::text = $2', [who.scope.userId, who.session])).rowCount === 0) throw new SignedOutError();
  }
  async #context(c: Client, s: DbScope, o: Offer): Promise<CommandContext> {
    const site = await this.#site(c, s.userId, o), now = this.#iso(), destinations = this.#trips(site, o);
    // A rule result is stored in a transaction of its own. If the save after it broke, its version is taken although the offer never reached it.
    const savedVersion = (await c.query<{ v: number }>('SELECT coalesce(max(facts_version), 0)::int AS v FROM rule_results WHERE offer_id = $1', [o.id])).rows[0]!.v;
    const plan = planRun(now, site.donor!, site.receiver ?? site.donor!); // only used while there is no destination
    return { now, savedVersion, destinations, plan: { pickupAt: plan.pickupAt, dropoffAt: plan.dropoffAt, receiverClosesAt: null }, receiver: null, verifyCode: (code, hash) => this.#codes.verify(o.id, code, hash), verifyArrival: (code, hash) => this.#codes.verify(arrivalKey(o.id), code, hash) };
  }
  /** The trip to every destination of the area. After approval the plan stays what the dispatcher saw. A pickup already under way is measured from now. */
  #trips(site: Site, o: Offer): Destination[] {
    const now = this.#iso(), today = localParts(now, o.timeZone).date, clock = (t: string | null) => { if (t === null) return null; const [h, m] = t.split(':').map(Number); return zonedToUtc(today, h!, m!, o.timeZone); };
    return site.receivers.map((r) => {
      const plan = planRun(now, site.donor!, r), pickupAt = o.status === 'CLAIMED' ? now : plan.pickupAt;
      return { id: r.id, nonprofit: r.nonprofit, accepts: r.accepts, closed: r.closed, opensAt: clock(r.opens), closesAt: clock(r.closes), pickupAt, dropoffAt: new Date(Date.parse(pickupAt) + Date.parse(plan.dropoffAt) - Date.parse(plan.pickupAt)).toISOString(), meters: plan.meters };
    });
  }
  /** The places of one area. An offer names its own, because someone who works above the areas sees several. Without an offer it is the area of the person, and their own place in it. */
  async #site(c: Client, who: string, o?: Offer): Promise<Site> {
    const { time_zone } = (await c.query<{ time_zone: string }>('SELECT time_zone FROM regions')).rows[0]!;
    const all = (await c.query<Party & { own: boolean }>(`SELECT id, name, kind, place_type AS type, lat, lng, nonprofit, accepts, to_char(opens_local, 'HH24:MI') AS opens, to_char(closes_local, 'HH24:MI') AS closes, closed_at IS NOT NULL AS closed, org_path::text AS path, id = (SELECT place_id FROM people WHERE id = $1) AS own
      FROM parties ORDER BY nlevel(org_path), org_path, name, id`, [who])).rows;
    const own = all.find((x) => x.own) ?? null;
    if (o) {
      const donor = all.find((x) => x.id === o.donorId), receiver = o.receiverId === null ? null : all.find((x) => x.id === o.receiverId);
      if (!donor || receiver === undefined) throw new Error('A place of this offer is not there');
      return { time_zone, path: donor.path, own, donor, receiver, sources: [], receivers: all.filter((x) => x.kind === 'receiver' && x.path === donor.path) };
    }
    const path = own?.path ?? all[0]?.path ?? '', here = all.filter((x) => x.path === path && !x.closed), sources = here.filter((x) => x.kind === 'donor'), receivers = here.filter((x) => x.kind === 'receiver');
    const donor = own?.kind === 'donor' ? own : sources[0] ?? null, near = donor && [...receivers].sort((a, b) => haversineMeters(donor, a) - haversineMeters(donor, b))[0];
    return { time_zone, path, own, donor, receiver: own?.kind === 'receiver' ? own : near ?? receivers[0] ?? null, sources, receivers };
  }
  #iso(): string { return new Date(this.#now()).toISOString(); }
}
