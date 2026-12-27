import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { fits, type Booking, type ExtractResult, type ExtractionInput, type QuotaStore, type QuotaUsage, type Scope } from '@frd/ai';
import { addDays, applyCommand, canSee, CLOSED, COUNTRY_PROFILES, createOffer, dueNext, lateWarnings, localParts, nextQuestions, planRun, reconcile, zonedToUtc, type Actor, type Command, type CommandContext, type CommandError, type Offer, type PhotoObservation, type Role, type Status } from '@frd/domain';
import { withScope, type Client, type DbScope } from '@frd/db';
import type { HandoverCodes } from '@frd/platform';

export interface Pools { app: Pool; rules: Pool; ai: Pool; timer: Pool }
export interface Person { scope: DbScope; role: Role; /** Goes up when the account, role or password changes. */ session?: string }
/** The account was closed or changed while the request was on its way. */
export class SignedOutError extends Error {}
export interface Place { timeZone: string; donor: string; receiver: string; closes: string | null; pickupAt: string; dropoffAt: string; meters: number }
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

export const NOBODY = '00000000-0000-0000-0000-000000000000';
export interface AuditEntry { seq: number; at: string; action: string; actorKind: string; actorRole: string | null; actorId: string | null; delta: Record<string, unknown>; hash: string }
interface Site { time_zone: string; path: string; donor: { id: string; name: string; lat: number; lng: number }; receiver: { id: string; name: string; lat: number; lng: number; nonprofit: boolean | null; closes: string | null } }
/** Written into the query, not sent beside it: Postgres can only see that the small index of open offers fits when the states stand there. */
const SHUT = CLOSED.map((s) => `'${s}'`).join(', ');
export type Outcome = { ok: true; offer: Offer } | { ok: false; offer: Offer; error: CommandError };

export class OfferService {
  readonly #p: Pools; readonly #codes: HandoverCodes; readonly #now: () => number; readonly #gateway: Extractor; readonly #quotaFor: (s: DbScope) => QuotaStore; readonly #stuck = new Map<string, number>(); readonly #reading = new Set<string>();
  constructor(o: { pools: Pools; codes: HandoverCodes; now: () => number; gateway: Extractor; quotaFor: (s: DbScope) => QuotaStore }) { this.#p = o.pools; this.#codes = o.codes; this.#now = o.now; this.#gateway = o.gateway; this.#quotaFor = o.quotaFor; }

  async get(who: Person, id: string): Promise<Offer | null> { return withScope(this.#p.app, who.scope, async (c) => (await c.query<{ state: Offer }>('SELECT state FROM offers WHERE id = $1', [id])).rows[0]?.state ?? null); }

  /** Newest first. The page after this one starts at `next`. Events stay out, because a list does not show them. */
  async list(who: Person, open: boolean, before: string | null, limit = 50): Promise<{ offers: Offer[]; next: string | null }> {
    const [at, id] = before?.split('_') ?? [], own = who.role === 'volunteer' ? (open ? "AND (status = 'ACCEPTED' OR volunteer_id = $4)" : 'AND volunteer_id = $4') : `${who.role === 'charity' ? 'AND approved ' : ''}AND $4::text IS NOT NULL`;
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
      const zone = (await this.#site(c)).time_zone, from = zonedToUtc(addDays(localParts(this.#iso(), zone).date, 1 - days), 0, 0, zone);
      return (await c.query<{ day: string; status: Status; n: number }>(`SELECT to_char(created_at AT TIME ZONE $1, 'YYYY-MM-DD') AS day, status, count(*)::int AS n FROM offers WHERE created_at >= $2 AND counted GROUP BY 1, 2 ORDER BY 1, 2`, [zone, from])).rows;
    });
  }
  /** Every line of every offer in those days, for a spreadsheet. Codes and numbers only, no names. */
  async export(who: Person, days: number): Promise<{ timeZone: string; offers: Offer[] }> {
    return withScope(this.#p.app, who.scope, async (c) => {
      const zone = (await this.#site(c)).time_zone, from = zonedToUtc(addDays(localParts(this.#iso(), zone).date, 1 - days), 0, 0, zone);
      return { timeZone: zone, offers: (await c.query<{ state: Offer }>(`SELECT state FROM offers WHERE created_at >= $1 AND counted ORDER BY created_at, id LIMIT 20000`, [from])).rows.map((r) => r.state) };
    });
  }
  /** Names for the dockets. An admin can see offers of several branches. */
  async parties(who: Person): Promise<Record<string, string>> { return withScope(this.#p.app, who.scope, async (c) => Object.fromEntries((await c.query<{ id: string; name: string }>('SELECT id, name FROM parties')).rows.map((r) => [r.id, r.name]))); }
  /** The bakery and the charity of an offer, or of the person's own branch. */
  async place(who: Person, o?: Offer): Promise<Place> {
    const s = await withScope(this.#p.app, who.scope, (c) => this.#site(c, o));
    return { timeZone: s.time_zone, donor: s.donor.name, receiver: s.receiver.name, closes: s.receiver.closes, ...planRun(this.#iso(), s.donor, s.receiver) };
  }

  async submit(who: Person, input: { clientKey: string; message: string; photos: PhotoObservation[] }): Promise<{ created: boolean; offer: Offer | null; trace: ExtractResult['trace'] | null } | 'no_branch'> {
    const s = who.scope, capturedAt = this.#iso();
    const first = await withScope(this.#p.app, s, async (c) => {
      await this.#stillIn(c, who);
      const site = await this.#site(c); if (site.path !== s.orgPath) return null; // an offer belongs to one branch, and this person works above the branches
      const o = createOffer({ id: randomUUID(), clientKey: input.clientKey, tenantId: s.tenantId, regionId: s.regionId, countryCode: s.countryCode, orgPath: s.orgPath, donorId: site.donor.id, receiverId: site.receiver.id, timeZone: site.time_zone, capturedAt, pickupWindowEnd: null });
      const r = await c.query('INSERT INTO offers (id, tenant_id, region_id, country_code, org_path, client_key, status, state, due_at, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (tenant_id, client_key) DO NOTHING', [o.id, ...scopeValues(s), s.orgPath, o.clientKey, o.status, o, dueNext(o)?.at ?? null, capturedAt]);
      if (r.rowCount === 1) return { created: true, offer: o };
      return { created: false, offer: (await c.query<{ state: Offer }>('SELECT state FROM offers WHERE client_key = $1', [input.clientKey])).rows[0]?.state ?? null };
    });
    if (!first) return 'no_branch';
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
    const done = await this.#run(s, id, { type: 'recordExtraction', lines: draft.lines, warnings, questions: nextQuestions(draft).length, pickupWindowEnd: draft.pickupWindowEnd }, r.provider);
    if (done!.ok || !done!.offer.confirmedBy) return { offer: done!.offer, trace: r.trace };
    // Somebody stated the facts first. The reading is no longer a draft, but what it saw still counts.
    let offer = done!.offer;
    for (const w of lateWarnings(offer, { lines: draft.lines, warnings })) offer = (await this.#run(s, id, w, { kind: 'system', name: 'intake' }))!.offer;
    return { offer, trace: r.trace };
  }

  command(who: Person, id: string, cmd: Command, seen?: number): Promise<Outcome | null> {
    const c = cmd.type === 'claim' || cmd.type === 'reissueCode' ? { ...cmd, codeHash: this.#codes.issue(id).hash } : cmd;
    return this.#run(who.scope, id, c, { kind: 'human', userId: who.scope.userId, role: who.role }, who, seen);
  }
  /** Expires offers that are over and frees runs that nobody picked up. Safe to run in several processes: the row lock and the workflow decide again. */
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
    return moved;
  }

  /** An attempt that was refused leaves the offer as it is, so it needs its own entry. Codes only, never what was sent. */
  refused(who: Person, id: string, command: string, reason: string): Promise<unknown> { return withScope(this.#p.app, who.scope, (c) => c.query('SELECT audit_refusal($1, $2, $3, $4)', [id, who.role, command, reason])); }
  audit(who: Person, id: string): Promise<AuditEntry[]> {
    return withScope(this.#p.app, who.scope, async (c) => (await c.query<AuditEntry>('SELECT seq::int, at, action, actor_kind AS "actorKind", actor_role AS "actorRole", actor_id AS "actorId", delta, hash FROM audit_log WHERE offer_id = $1 ORDER BY seq', [id])).rows);
  }
  revealCode(o: Offer): string | null { return o.status === 'CLAIMED' && o.handover ? this.#codes.reveal(o.id, o.handover.codeHash) : null; }

  /** One lock, one decision, one save. The rule result is stored by its own database role before the offer may move. */
  async #run(s: DbScope, id: string, cmd: Command, actor: Actor, who?: Person, seen?: number): Promise<Outcome | null> {
    return withScope(this.#p.app, s, async (c) => {
      if (who) await this.#stillIn(c, who);
      const row = (await c.query<{ state: Offer }>('SELECT state FROM offers WHERE id = $1 FOR NO KEY UPDATE', [id])).rows[0];
      if (!row) return null;
      const before = row.state, r = applyCommand(before, cmd, actor, { ...(await this.#context(c, before)), ...(seen === undefined ? {} : { seen }) }), o = r.offer;
      if (o === before) return r;
      if (o.factsVersion !== before.factsVersion) await withScope(this.#p.rules, s, (x) => x.query('INSERT INTO rule_results (offer_id, tenant_id, region_id, country_code, facts_version, facts, decision, report, pack_id, pack_version) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)', [id, ...scopeValues(s), o.factsVersion, JSON.stringify(o.lines), o.ruleReport!.decision, o.ruleReport, o.ruleReport!.packId, o.ruleReport!.packVersion]));
      if (o.approval && o.approval.factsVersion === o.factsVersion && before.approval === null) await c.query('INSERT INTO approvals (offer_id, tenant_id, region_id, country_code, facts_version, dispatcher_id) VALUES ($1,$2,$3,$4,$5,$6)', [id, ...scopeValues(s), o.factsVersion, o.approval.dispatcherId]);
      await c.query('UPDATE offers SET status = $2, facts_version = $3, state = $4, due_at = $5 WHERE id = $1', [id, o.status, o.factsVersion, o, dueNext(o)?.at ?? null]);
      for (const e of o.events.slice(before.events.length)) await c.query('INSERT INTO offer_events (offer_id, seq, tenant_id, region_id, country_code, at, type, from_status, to_status, actor_kind, actor, attribution, detail) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)', [id, e.seq, ...scopeValues(s), e.at, e.type, e.from, e.to, e.actor.kind, e.actor, e.attribution, e.detail]);
      return r;
    });
  }
  /** The first check was before the request had fully arrived. This one is in the transaction that writes. */
  async #stillIn(c: Client, who: Person): Promise<void> {
    if (who.session !== undefined && (await c.query('SELECT 1 FROM people WHERE id = $1 AND closed_at IS NULL AND anonymized_at IS NULL AND session_no::text = $2', [who.scope.userId, who.session])).rowCount === 0) throw new SignedOutError();
  }
  async #context(c: Client, o: Offer): Promise<CommandContext> {
    const site = await this.#site(c, o), now = this.#iso();
    // A rule result is stored in a transaction of its own. If the save after it broke, its version is taken although the offer never reached it.
    const savedVersion = (await c.query<{ v: number }>('SELECT coalesce(max(facts_version), 0)::int AS v FROM rule_results WHERE offer_id = $1', [o.id])).rows[0]!.v;
    // After approval the plan stays what the dispatcher saw. A pickup already under way is measured from now.
    const plan = planRun(now, site.donor, site.receiver);
    const pickupAt = o.status === 'CLAIMED' ? now : plan.pickupAt;
    const dropoffAt = new Date(Date.parse(pickupAt) + (Date.parse(plan.dropoffAt) - Date.parse(plan.pickupAt))).toISOString();
    const [h, m] = (site.receiver.closes ?? '').split(':').map(Number);
    return { now, savedVersion, plan: { pickupAt, dropoffAt, receiverClosesAt: site.receiver.closes === null ? null : zonedToUtc(localParts(now, o.timeZone).date, h!, m!, o.timeZone) }, receiver: { id: site.receiver.id, nonprofit: site.receiver.nonprofit }, verifyCode: (code, hash) => this.#codes.verify(o.id, code, hash) };
  }
  /** One bakery and one charity for each branch. An offer names its own, because someone who works above the branches sees several. */
  async #site(c: Client, o?: Offer): Promise<Site> {
    const zone = (await c.query<{ time_zone: string }>('SELECT time_zone FROM regions')).rows[0]!;
    const p = (await c.query<{ id: string; name: string; kind: string; lat: number; lng: number; nonprofit: boolean | null; closes: string | null; path: string }>("SELECT id, name, kind, lat, lng, nonprofit, to_char(closes_local, 'HH24:MI') AS closes, org_path::text AS path FROM parties ORDER BY nlevel(org_path), org_path, name")).rows;
    const donor = p.find((x) => (o ? x.id === o.donorId : x.kind === 'donor')), receiver = p.find((x) => (o ? x.id === o.receiverId : x.kind === 'receiver' && x.path === donor?.path));
    if (!donor || !receiver) throw new Error('This branch has no donor or no receiver');
    return { time_zone: zone.time_zone, path: donor.path, donor, receiver };
  }
  #iso(): string { return new Date(this.#now()).toISOString(); }
}
