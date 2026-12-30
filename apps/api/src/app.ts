import { createHmac, randomBytes } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { validate, type QuotaLimits } from '@frd/ai';
import { canSee, JUDGES, describeResult, describeWarning, packForCountry, type Lang, type Offer, type Role } from '@frd/domain';
import { missingMigrations, withScope, outOfTime, type DbScope } from '@frd/db';
import { BusyError, HandoverCodes, PasswordHasher, TokenSigner, traceId, type Log, type PushOptions } from '@frd/platform';
import { NOBODY, OfferService, PgQuotaStore, SignedOutError, type Extractor, type Person, type Place, type Pools } from './service.ts';
import { AdminService, adminRefusal } from './admin.ts';
import { exportCsv } from './export.ts';
import { Practice, SOONEST } from './practice.ts';
import { Timer } from './timer.ts';
import { InboxService, parseRead } from './inbox.ts';
import { parseDevice, parseEndpoint, PushService } from './push.ts';
import { OverviewService } from './overview.ts';
import { JoinService, parseAnswers, parseDecision, parseJoin, parseOpen } from './join.ts';
import { bool, obj, isCommand, isPath, takeSeen, isUuid, parseBranch, parseBranchChange, parseBranchSession, parseOwnPassword, parsePerson, parsePersonChange, parsePlace, parsePlaceChange, parseServed, parseCommand, parseOffer, parseSession, isCursor } from './validate.ts';

export interface AppOptions { pools: Pools; secret: string; /** Shared by every request. */ gateway: Extractor; simulatedCosts?: () => boolean; limits?: QuotaLimits; /** The most offers in one spreadsheet. */ exportRows?: number; now?: () => number; /** Quiet unless the caller passes one. */ log?: Log; /** People reach this over https, so browsers are told to stay on it. */ https?: boolean; /** Web push. Without it there is no button, no route and no call out. */ push?: PushOptions; /** The built web app, by path. */ web?: ReadonlyMap<string, WebFile> }
export interface WebFile { type: string; body: Buffer }
/** An answer that is not JSON. */
class Raw { readonly type: string; readonly body: Buffer | string; readonly headers: Record<string, string>; constructor(type: string, body: Buffer | string, headers: Record<string, string> = {}) { this.type = type; this.body = body; this.headers = headers; } }
/** Someone who has asked to join. No role that the rest of the app knows, so the compiler lets them reach nothing but `applicantRoute`. */
interface Applicant extends Omit<Person, 'role'> { role: 'applicant' }
type Who = (Person | Applicant) & { name: string; mustChange: boolean; practice: boolean };
interface Seen { route: string; who: Who | null; offer: string | null }
class HttpError extends Error { readonly status: number; constructor(status: number, code: string) { super(code); this.status = status; } }
export interface App extends Server { /** Moves what is due, and lets the partners in practice take their turn. */ sweep(): Promise<number>; /** Calls it when something is due. Nothing happens before it is started. */ timer: Timer; /** Sends the notes, by a timer of its own. Null while push is off. */ push: PushService | null; start(): Promise<void>; stop(): Promise<void> }

export function createApp(o: AppOptions): App {
  const now = o.now ?? Date.now, limits = o.limits ?? { maxCallsPerDay: 200, maxMicroUsdPerDay: 1_000_000 }, simulated = o.simulatedCosts ?? (() => true), log = o.log ?? (() => {});
  const hasher = new PasswordHasher(), tokens = new TokenSigner(o.secret, now), codes = new HandoverCodes(o.secret);
  const quotaFor = (s: DbScope) => new PgQuotaStore(o.pools.ai, s, limits, simulated);
  const admin = new AdminService(o.pools.app, hasher, now), joining = new JoinService(o.pools.app, hasher, now, o.secret), overview = new OverviewService(o.pools.app, now), inbox = new InboxService(o.pools.app, now);
  const saved = (at: number) => timer.hear(at), offers = new OfferService({ pools: o.pools, codes, now, gateway: o.gateway, quotaFor, saved }), practice = new Practice({ pools: o.pools, codes, now, joining, log, saved });
  const push = o.push ? new PushService({ pools: o.pools, now, push: o.push, log }) : null, noted = () => push?.timer.hear(now()); // after a save that can leave a note
  const sweep = async () => { try { return (await offers.sweep((offer_id, error) => log('timer could not move an offer', { offer_id, error }))) + (await quietly(practice.round()) ?? 0); } finally { noted(); } };
  const timer = new Timer({ now, log, round: sweep, next: async () => { const at = [await offers.nextDue(), practice.next].filter((x) => x !== null); return at.length > 0 ? Math.min(...at) : null; } });
  /** Practice never holds up anything else. */
  const quietly = <T>(work: Promise<T>) => work.catch((error: unknown) => { log('practice failed', { error }); return null; });

  /** The token says who and where. The role and the branch are read from the database on every request. */
  async function person(t: Record<string, string>): Promise<Who> {
    const wide = { tenantId: t['tenantId']!, regionId: t['regionId']!, countryCode: t['countryCode']!, orgPath: t['orgPath']!, userId: t['userId']! };
    const p = await withScope(o.pools.app, wide, async (c) => (await c.query<{ role: Role | 'applicant'; org_path: string; display_name: string; must_change: boolean; practice: boolean }>('SELECT role, org_path::text, display_name, must_change, (SELECT in_practice()) AS practice FROM people WHERE id = $1 AND anonymized_at IS NULL AND closed_at IS NULL AND session_no::text = $2', [wide.userId, t['session'] ?? ''])).rows[0]);
    if (!p) throw new HttpError(401, 'sign_in_needed');
    return { scope: { ...wide, orgPath: p.org_path }, role: p.role, session: t['session']!, name: p.display_name, mustChange: p.must_change, practice: p.practice } as Who;
  }
  /** Ten wrong passwords for one login, then a wait. Each try is counted before its password is checked, in the database, so tries sent together, a restart or a second process win no more of them. */
  const LIMIT = 10, WAIT = '15 minutes';
  const takeTry = async (key: Buffer) => { if (!(await o.pools.app.query<{ ok: boolean }>('SELECT take_sign_in_try($1, $2, $3, $4) AS ok', [key, new Date(now()), LIMIT, WAIT])).rows[0]!.ok) throw new HttpError(429, 'too_many_tries'); };
  const endTry = (key: Buffer, signedIn: boolean) => o.pools.app.query('SELECT end_sign_in_try($1, $2)', [key, signedIn]);
  async function signIn(body: unknown) {
    const b = parseBranchSession(body), at = b && (await o.pools.app.query<{ tenant_id: string; region_id: string; country_code: string }>('SELECT * FROM branch_for_sign_in($1)', [b.branch.trim().toLowerCase()])).rows[0];
    // An unknown branch goes on like an unknown login, so the answer does not say which one was wrong.
    const s = b ? { tenantId: at?.tenant_id ?? NOBODY, regionId: at?.region_id ?? NOBODY, countryCode: at?.country_code ?? 'XX', login: b.login.trim().toLowerCase(), password: b.password } : parseSession(body);
    if (!s) throw new HttpError(400, 'not_valid');
    const key = createHmac('sha256', o.secret).update(`sign-in ${s.tenantId} ${s.login}`).digest();
    await takeTry(key);
    // A try that ends in a fault, such as a full queue, was never checked, so it does not count.
    const p = await checkPassword(s).catch(async (e: unknown) => { await endTry(key, false).catch(() => {}); throw e; });
    if (!p) throw new HttpError(401, 'sign_in_failed');
    await endTry(key, true);
    return { token: tokens.sign({ userId: p.id, tenantId: s.tenantId, regionId: s.regionId, countryCode: s.countryCode, orgPath: p.org_path, session: String(p.session_no) }, 8 * 3600) };
  }
  async function checkPassword(s: { tenantId: string; regionId: string; countryCode: string; login: string; password: string }) {
    const root = s.countryCode.toLowerCase();
    const p = await withScope(o.pools.app, { ...s, orgPath: root, userId: NOBODY }, async (c) => (await c.query<{ id: string; org_path: string; password_hash: string | null; session_no: number }>('SELECT id, org_path::text, password_hash, session_no FROM people WHERE login = $1 AND closed_at IS NULL', [s.login])).rows[0]);
    // An unknown login still costs one hash, so the answer time does not reveal it.
    const ok = p?.password_hash ? await hasher.verify(p.password_hash, s.password) : (await hasher.hash(s.password), false);
    return ok ? p : null;
  }

  async function route(req: IncomingMessage, seen: Seen): Promise<[number, unknown]> {
    const { pathname, searchParams: q } = address(req.url ?? '/'), parts = pathname.split('/').filter(Boolean), at = `${req.method} /${parts.map((p, i) => ((parts[1] === 'offers' && i === 2) || (parts[1] === 'admin' && i === 3) ? ':id' : p)).join('/')}`;
    if (at === 'GET /healthz') { seen.route = at; return [200, { ok: true }]; }
    if (at === 'GET /readyz') { seen.route = at; return ready(); }
    const file = req.method === 'GET' ? o.web?.get(pathname) : undefined;
    if (file) { seen.route = `GET ${pathname}`; return [200, new Raw(file.type, file.body, WEB_HEADERS)]; }
    if (at === 'POST /v1/sessions') { seen.route = at; return [201, await signIn(await json(req))]; }
    if (at === 'GET /v1/join/areas') { seen.route = at; return [200, { areas: await joining.areas() }]; }
    if (at === 'POST /v1/join') {
      seen.route = at; const p = parseJoin(await json(req)); if (!p) throw new HttpError(400, 'not_valid');
      const r = await joining.apply(p); if (r !== 'ok') throw new HttpError(r === 'too_many_tries' ? 429 : 409, r);
      noted();
      await quietly(practice.welcome(p.area.trim().toLowerCase()));
      return [201, { ok: true }]; // no id and no name: they sign in to see more
    }
    const t = tokens.verify((req.headers.authorization ?? '').replace(/^Bearer /, ''));
    if (!t) throw new HttpError(401, 'sign_in_needed');
    // The whole request first, then who sent it. Someone who sends slowly must not outlast their account.
    const sent = req.method === 'POST' || req.method === 'PATCH' || at === 'DELETE /v1/me/push' ? await raw(req) : '', body = () => parsed(sent);
    const who = await person(t);
    seen.who = who;
    if (parts[1] === 'offers' && isUuid(parts[2] ?? '')) seen.offer = parts[2]!;
    if (ROUTES.has(at)) seen.route = at;
    if (who.mustChange && at !== 'GET /v1/me' && at !== 'POST /v1/me/password') throw new HttpError(403, 'password_change_needed');
    if (who.practice) practice.saw(who);
    if (who.role === 'applicant') return applicantRoute(at, who, body);
    if (parts[1] === 'admin') return adminRoute(at, parts[3] ?? '', who, body);
    const lang = q.get('lang') === 'ar' ? 'ar' : q.get('lang') === 'en' ? 'en' : null;
    switch (at) {
      case 'GET /v1/me': return [200, { id: who.scope.userId, name: who.name, role: who.role, country: who.scope.countryCode, branch: who.scope.orgPath, mustChange: who.mustChange, now: new Date(now()).toISOString(), place: await offers.place(who), parties: await offers.parties(who), ...(await offers.hasPlace(who) ? {} : { noPlace: true }), ...(await overview.allowed(who) ? { overview: true } : {}), ...(who.practice ? { practice: { partners: await practice.partners(who.scope) } } : {}), reader: who.practice || simulated() ? 'offline' : 'live', ...(push ? { push: push.publicKey } : {}) }];
      case 'POST /v1/me/push': case 'DELETE /v1/me/push': {
        if (!push) throw new HttpError(404, 'not_found');
        if (at.startsWith('DELETE')) { const e = parseEndpoint(body()); if (!e) throw new HttpError(400, 'not_valid'); await push.remove(who, e); return [200, { ok: true }]; }
        const d = parseDevice(body()); if (!d) throw new HttpError(400, 'not_valid');
        if (!(await push.save(who, d))) throw new HttpError(403, 'role_not_permitted');
        return [201, { ok: true }];
      }
      case 'POST /v1/me/password': return ownPassword(who, body());
      case 'GET /v1/me/training': case 'POST /v1/me/training': if (who.role !== 'volunteer') throw new HttpError(403, 'role_not_permitted'); return training(at, who, body);
      case 'GET /v1/offers': {
        const before = q.get('before');
        if (before !== null && !isCursor(before)) throw new HttpError(400, 'not_valid');
        const r = await offers.list(who, q.get('state') !== 'closed', before);
        if (who.practice && q.get('state') !== 'closed' && r.offers.length === 0) { await quietly(practice.fill(who)); noted(); timer.hear(now() + SOONEST); }
        return [200, { offers: r.offers.map((x) => view(who.role, x)), next: r.next, now: new Date(now()).toISOString() }];
      }
      case 'GET /v1/totals': case 'GET /v1/offers.csv': {
        if (who.role !== 'dispatcher' && who.role !== 'admin') throw new HttpError(403, 'role_not_permitted');
        const days = daysOf(q), max = o.exportRows ?? 20_000;
        if (at === 'GET /v1/totals') return [200, { days, totals: await offers.totals(who, days) }];
        const { timeZone, offers: xs } = await offers.export(who, days, max);
        if (xs.length > max) throw new HttpError(409, 'too_many_rows'); // a file with days missing would look complete
        return [200, new Raw('text/csv; charset=utf-8', exportCsv(xs, timeZone), { 'content-disposition': `attachment; filename="offers-${days}-days.csv"` })];
      }
      case 'GET /v1/inbox': return [200, await inbox.list(who)];
      case 'POST /v1/inbox/read': { const ids = parseRead(body()); if (!ids) throw new HttpError(400, 'not_valid'); await inbox.read(who, ids); return [200, await inbox.list(who)]; }
      case 'GET /v1/overview': {
        // The right belongs to the account, whatever its role is. The function in Postgres asks again and gives no row without it.
        if (!(await overview.allowed(who))) throw new HttpError(403, 'role_not_permitted');
        const days = daysOf(q); return [200, { days, counts: await overview.counts(who, days) }];
      }
      case 'GET /v1/operations': {
        if (who.role !== 'dispatcher' && who.role !== 'admin') throw new HttpError(403, 'role_not_permitted');
        return [200, await overview.operations(who)];
      }
      case 'POST /v1/offers': {
        if (who.role !== 'donor' && who.role !== 'dispatcher') throw new HttpError(403, 'role_not_permitted');
        const input = parseOffer(body());
        if (!input) throw new HttpError(400, 'not_valid');
        const r = await (who.practice ? practice.offers : offers).submit(who, input);
        if (typeof r === 'string') throw new HttpError(409, r);
        return [r.created ? 201 : 200, { offer: r.offer && view(who.role, r.offer), trace: r.trace, ...(r.offer ? {} : { reason: 'not_an_offer' }) }];
      }
      case 'GET /v1/offers/:id': { const offer = await mine(who, parts[2]!); return [200, { offer: await whole(who, offer, lang) }]; }
      case 'GET /v1/offers/:id/destinations': {
        const offer = await mine(who, parts[2]!);
        if (who.role !== 'dispatcher') throw new HttpError(403, 'role_not_permitted');
        return [200, { destinations: await offers.destinations(who, offer) }];
      }
      case 'POST /v1/offers/:id/served': {
        const offer = await mine(who, parts[2]!);
        if (who.role !== 'charity') throw new HttpError(403, 'role_not_permitted');
        const n = parseServed(body());
        if (n === null) throw new HttpError(400, 'not_valid');
        if (offer.status !== 'RECEIVED') throw new HttpError(409, 'wrong_status');
        await offers.countServed(who, offer.id, n);
        return [201, { offer: await whole(who, offer, lang) }];
      }
      case 'GET /v1/offers/:id/handover-code': {
        const offer = await mine(who, parts[2]!);
        if (who.role !== 'donor') throw new HttpError(403, 'role_not_permitted');
        const code = offers.revealCode(offer);
        if (!code) throw new HttpError(409, 'wrong_status');
        return [200, { code }];
      }
      case 'GET /v1/offers/:id/arrival-code': {
        const offer = await mine(who, parts[2]!);
        if (who.role !== 'charity') throw new HttpError(403, 'role_not_permitted');
        const code = offers.revealArrivalCode(offer);
        if (!code) throw new HttpError(409, 'wrong_status');
        return [200, { code }];
      }
      case 'GET /v1/offers/:id/audit': {
        if (who.role !== 'dispatcher' && who.role !== 'admin') throw new HttpError(403, 'role_not_permitted');
        await mine(who, parts[2]!);
        return [200, { entries: await offers.audit(who, parts[2]!) }];
      }
      case 'POST /v1/offers/:id/commands': {
        const offer = await mine(who, parts[2]!, false);
        const { seen, rest } = takeSeen(body()), cmd = parseCommand(rest, { userId: who.scope.userId, role: who.role, at: new Date(now()).toISOString() });
        // Whoever judges the facts says which version was on their screen.
        if (!cmd || (JUDGES.includes(cmd.type) && seen === undefined)) {
          const type = (rest as { type?: unknown } | null)?.type;
          await offers.refused(who, parts[2]!, isCommand(type) ? type : 'unknown', 'not_valid');
          throw new HttpError(400, 'not_valid');
        }
        // Someone who may not see the offer may not move it either, and the refusal shows them nothing of it.
        // Taking a run is let through, so that a volunteer who was a second late reads that someone else has it.
        if (cmd.type !== 'claim' && !canSee(offer, who.role, who.scope.userId)) { await offers.refused(who, parts[2]!, cmd.type, 'role_not_permitted'); throw new HttpError(403, 'role_not_permitted'); }
        const r = await offers.command(who, parts[2]!, cmd, seen);
        if (!r) throw new HttpError(404, 'not_found');
        if (r.ok) noted();
        if (who.practice) timer.hear(now() + SOONEST); // a partner may be next
        const seesIt = canSee(r.offer, who.role, who.scope.userId);
        // A charity that said no is done with it. Where the food goes next is not theirs to see, so they get what they knew, closed.
        if (r.ok) return [200, { offer: seesIt || who.role !== 'charity' ? await whole(who, r.offer, lang) : view('charity', { ...offer, status: 'DECLINED' }, lang, await offers.place(who)) }];
        await offers.refused(who, parts[2]!, cmd.type, r.error.code);
        return [r.error.code === 'role_not_permitted' ? 403 : 409, { error: r.error.code, detail: r.error.detail ?? {}, ...(seesIt ? { offer: await whole(who, r.offer, lang) } : {}) }];
      }
      case 'GET /v1/quota': {
        if (who.role !== 'admin' && who.role !== 'dispatcher') throw new HttpError(403, 'role_not_permitted');
        const day = new Date(now()).toISOString().slice(0, 10);
        return [200, { day, limits, used: await quotaFor(who.scope).usage(who.scope.tenantId, day), simulated: simulated() }];
      }
      case 'GET /v1/policy-pack': return [200, { pack: packForCountry(who.scope.countryCode) }];
      default: throw new HttpError(404, 'not_found');
    }
  }
  async function ownPassword(who: Who, sent: unknown): Promise<[number, unknown]> {
    const p = parseOwnPassword(sent);
    if (!p) throw new HttpError(400, 'password_too_short');
    // Whoever finds a screen open could guess here as well, so these tries have a count of their own.
    const key = createHmac('sha256', o.secret).update(`own password ${who.scope.userId}`).digest();
    await takeTry(key);
    const r = await admin.ownPassword(who, p.old, p.fresh).catch(async (e: unknown) => { await endTry(key, false).catch(() => {}); throw e; });
    if (r !== 'wrong_password') await endTry(key, true);
    if (r !== 'ok') throw new HttpError(409, r);
    return [200, { ok: true }]; // the sessions from before have ended, so the person signs in again
  }
  /** Everything an applicant can reach. Any other request is refused here, before a line of the app runs for them, and row security shows them nothing either. */
  async function applicantRoute(at: string, who: Applicant & { name: string; mustChange: boolean; practice: boolean }, body: () => unknown): Promise<[number, unknown]> {
    switch (at) {
      case 'GET /v1/me': return [200, { id: who.scope.userId, name: who.name, role: who.role, country: who.scope.countryCode, mustChange: who.mustChange, now: new Date(now()).toISOString(), ...(who.practice ? { practice: { partners: [] } } : {}) }];
      case 'POST /v1/me/password': return ownPassword(who, body());
      case 'GET /v1/me/application': return [200, { application: await joining.mine(who.scope) }];
      case 'GET /v1/me/training': case 'POST /v1/me/training': return training(at, who, body);
      default: throw new HttpError(403, 'role_not_permitted');
    }
  }
  /** For an applicant, and for a volunteer from before, who is shown the cards and not locked out. */
  async function training(at: string, who: Who, body: () => unknown): Promise<[number, unknown]> {
    const t = await joining.training(who.scope);
    if (at.startsWith('GET')) return [200, t];
    const p = parseAnswers(body());
    if (!p) throw new HttpError(400, 'not_valid');
    if (p.version !== t.training.version) throw new HttpError(409, 'training_changed');
    const r = await joining.answer(who.scope, p.answers);
    if (r.passed && who.practice && who.role === 'applicant') await quietly(practice.welcome(who.scope));
    return [200, r];
  }
  /** One offer with everything its screen shows. */
  async function whole(who: Person & { practice: boolean }, o: Offer, lang: Lang | null) {
    const people = o.status === 'RECEIVED' ? await offers.served(who, o.id) : null, told = who.practice && who.role === 'volunteer' && o.claim?.volunteerId === who.scope.userId ? practice.told(o) : null;
    return { ...view(who.role, o, lang, await offers.place(who, o)), ...(people === null ? {} : { served: people }), ...(told ? { told } : {}) };
  }
  /** Up is not the same as able to work. A container that is not ready gets no traffic, and is not restarted. */
  async function ready(): Promise<[number, unknown]> {
    try {
      const missing = await missingMigrations(o.pools.app);
      return missing.length === 0 ? [200, { ready: true }] : [503, { ready: false, reason: 'migrations_missing', missing: missing.length }];
    } catch (error) { log('not ready', { error }); return [503, { ready: false, reason: 'database' }]; }
  }
  /** Everything an admin manages. The role is checked here, and again by row security as each query runs. */
  async function adminRoute(at: string, id: string, who: Person, body: () => unknown): Promise<[number, unknown]> {
    if (!ROUTES.has(at)) throw new HttpError(404, 'not_found');
    if (who.role !== 'admin') throw new HttpError(403, 'role_not_permitted');
    const need = <T>(x: T | null): T => { if (x === null) throw new HttpError(400, 'not_valid'); return x; }, found = (ok: boolean): [number, unknown] => { if (!ok) throw new HttpError(404, 'not_found'); return [200, { ok }]; };
    if ((at.includes('/people/:id') || at.includes('/places/:id') || at.includes('/applications/:id')) && !isUuid(id)) throw new HttpError(404, 'not_found');
    if (at.includes('/branches/:id') && !isPath(id)) throw new HttpError(404, 'not_found');
    try {
      switch (at) {
        case 'GET /v1/admin/people': return [200, { people: await admin.people(who) }];
        case 'POST /v1/admin/people': return [201, await admin.addPerson(who, need(parsePerson(body())))];
        case 'PATCH /v1/admin/people/:id': return found(await admin.changePerson(who, id, need(parsePersonChange(body()))));
        case 'POST /v1/admin/people/:id/password': { if (id === who.scope.userId) throw new HttpError(409, 'own_account'); const password = await admin.newPassword(who, id); if (!password) throw new HttpError(404, 'not_found'); return [200, { password }]; }
        case 'POST /v1/admin/people/:id/overview': {
          const b = body() as { allowed: boolean }; if (validate(b, obj({ allowed: bool })).length > 0) throw new HttpError(400, 'not_valid');
          if (!(await overview.allowed(who))) throw new HttpError(403, 'role_not_permitted');
          if (id === who.scope.userId) throw new HttpError(409, 'own_account'); // the last one could never get it back
          return found(await overview.give(who, id, b.allowed));
        }
        case 'GET /v1/admin/branches': return [200, { branches: await admin.branches(who) }];
        case 'POST /v1/admin/branches': return [201, { path: await admin.addBranch(who, need(parseBranch(body()))) }];
        case 'PATCH /v1/admin/branches/:id': return found(await admin.changeBranch(who, id, need(parseBranchChange(body()))));
        case 'POST /v1/admin/branches/:id/joining': return found(await joining.setOpen(who, id, need(parseOpen(body()))));
        case 'GET /v1/admin/applications': return [200, { applications: await joining.list(who) }];
        case 'POST /v1/admin/applications/:id': return found(await joining.decide(who, id, need(parseDecision(body()))));
        case 'GET /v1/admin/places': return [200, { places: await admin.places(who) }];
        case 'POST /v1/admin/places': return [201, { id: await admin.addPlace(who, need(parsePlace(body()))) }];
        case 'PATCH /v1/admin/places/:id': return found(await admin.changePlace(who, id, need(parsePlaceChange(body()))));
        default: return [200, { entries: await admin.log(who) }];
      }
    } catch (e) { const word = adminRefusal(e); if (word) throw new HttpError(word === 'not_valid' ? 400 : 409, word); throw e; }
  }
  /** Row security already hides other scopes. "Not yours" and "does not exist" get the same answer. */
  async function mine(who: Person, id: string, toSee = true): Promise<Offer> {
    const offer = isUuid(id) ? await offers.get(who, id) : null;
    if (!offer || (toSee && !canSee(offer, who.role, who.scope.userId))) throw new HttpError(404, 'not_found');
    return offer;
  }
  const server = createServer((req, res) => {
    const started = performance.now(), trace = traceId(req.headers.traceparent, () => randomBytes(16).toString('hex')), seen: Seen = { route: 'unmatched', who: null, offer: null };
    res.setHeader('x-trace-id', trace);
    if (o.https) res.setHeader('strict-transport-security', 'max-age=31536000; includeSubDomains');
    // The route is logged as a pattern and the offer by its id. A raw address could hold anything a caller typed.
    res.on('finish', () => log('request', { trace_id: trace, method: req.method, route: seen.route, status: res.statusCode, ms: Math.round(performance.now() - started), tenant_id: seen.who?.scope.tenantId, user_id: seen.who?.scope.userId, role: seen.who?.role, offer_id: seen.offer }));
    route(req, seen).then(([status, body]) => send(res, status, body), (error: unknown) => {
      if (error instanceof HttpError) return send(res, error.status, { error: error.message });
      if (error instanceof SignedOutError) return send(res, 401, { error: 'sign_in_needed' });
      if (error instanceof BusyError) return send(res, 503, { error: 'busy' });
      if (outOfTime(error)) { log('database too slow', { trace_id: trace, route: seen.route, error }); return send(res, 503, { error: 'busy' }); }
      log('request failed', { trace_id: trace, route: seen.route, error });
      return send(res, 500, { error: 'internal', trace_id: trace });
    });
  });
  const both = [timer, ...(push ? [push.timer] : [])];
  return Object.assign(server, { sweep, timer, push, start: async () => { await Promise.all(both.map((t) => t.start())); }, stop: async () => { await Promise.all(both.map((t) => t.stop())); } });
}
const daysOf = (q: URLSearchParams): number => { const days = Number(q.get('days') ?? 14); if (!Number.isInteger(days) || days < 1 || days > 92) throw new HttpError(400, 'not_valid'); return days; };
/** The page may load its own files, talk to its own server, and nothing else. */
const WEB_HEADERS = { 'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; font-src data:; img-src 'self' data:; connect-src 'self'; worker-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'", 'referrer-policy': 'no-referrer', 'cache-control': 'no-cache' };
const ROUTES = new Set(['GET /v1/me', 'POST /v1/me/password', 'POST /v1/me/push', 'DELETE /v1/me/push', 'GET /v1/me/application', 'GET /v1/me/training', 'POST /v1/me/training', 'GET /v1/admin/applications', 'POST /v1/admin/applications/:id', 'POST /v1/admin/branches/:id/joining', 'GET /v1/admin/people', 'POST /v1/admin/people', 'PATCH /v1/admin/people/:id', 'POST /v1/admin/people/:id/password', 'POST /v1/admin/people/:id/overview', 'GET /v1/admin/branches', 'POST /v1/admin/branches', 'PATCH /v1/admin/branches/:id', 'GET /v1/admin/places', 'POST /v1/admin/places', 'PATCH /v1/admin/places/:id', 'GET /v1/admin/log', 'GET /v1/offers', 'GET /v1/offers/:id/destinations', 'POST /v1/offers/:id/served', 'GET /v1/totals', 'GET /v1/overview', 'GET /v1/operations', 'GET /v1/inbox', 'POST /v1/inbox/read', 'GET /v1/offers.csv', 'POST /v1/offers', 'GET /v1/offers/:id', 'GET /v1/offers/:id/handover-code', 'GET /v1/offers/:id/arrival-code', 'GET /v1/offers/:id/audit', 'POST /v1/offers/:id/commands', 'GET /v1/quota', 'GET /v1/policy-pack']);
/** A charity does not see which other places were asked before it, or that they said no. */
const ASKED = ['charity_declined', 'answer_overdue', 'destination_set'];
function ownPart<T extends Pick<Offer, 'declined' | 'events' | 'status'>>(o: T): Omit<T, 'declined'> { const { declined: _, ...rest } = o; return { ...rest, events: o.events.filter((e) => !ASKED.includes(e.type) || e.to === 'DECLINED') }; }
/** The hash of a code is never sent out, not even to the volunteer. */
/** With a language, the rule results and warnings also come as sentences, so the iPhone app explains a rule in the same words. */
function view(role: Role, o: Offer, lang: Lang | null = null, place?: Place) { const { handover, arrivalCode: second, codeTries: _, orders, ...all } = o, rest = role === 'charity' ? ownPart(all) : all; return { ...rest, ...(orders && role === 'dispatcher' ? { orders } : {}), ...(place ? { place } : {}), ...(lang ? { says: { results: (o.ruleReport?.results ?? []).map((r) => describeResult(r, lang)), warnings: o.warnings.map((w) => describeWarning(w, lang)) } } : {}), handover: handover && { attempts: handover.attempts, locked: handover.locked, counts: handover.counts, at: handover.at }, ...(second ? { arrivalCode: { attempts: second.attempts, locked: second.locked } } : {}) }; }
function send(res: ServerResponse, status: number, body: unknown): void {
  if (body instanceof Raw) { res.writeHead(status, { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-type': body.type, ...body.headers }).end(body.body); return; }
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }).end(JSON.stringify(body)); }
async function raw(req: IncomingMessage): Promise<string> {
  const parts: Buffer[] = []; let size = 0;
  for await (const p of req as AsyncIterable<Buffer>) { size += p.length; if (size > 100_000) throw new HttpError(413, 'too_large'); parts.push(p); }
  return Buffer.concat(parts).toString('utf8');
}
function address(s: string): URL { try { return new URL(s, 'http://localhost'); } catch { throw new HttpError(400, 'not_valid'); } }
function parsed(s: string): unknown { try { return JSON.parse(s); } catch { throw new HttpError(400, 'not_json'); } }
const json = async (req: IncomingMessage): Promise<unknown> => parsed(await raw(req));
