import { randomBytes } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { QuotaLimits } from '@frd/ai';
import { canSee, packForCountry, type Offer, type Role } from '@frd/domain';
import { missingMigrations, withScope, type DbScope } from '@frd/db';
import { BusyError, HandoverCodes, PasswordHasher, TokenSigner, traceId, type Log } from '@frd/platform';
import { NOBODY, OfferService, PgQuotaStore, type Extractor, type Person, type Pools } from './service.ts';
import { exportCsv } from './export.ts';
import { isCommand, isUuid, parseBranchSession, parseCommand, parseOffer, parseSession } from './validate.ts';

export interface AppOptions { pools: Pools; secret: string; /** Shared by every request. */ gateway: Extractor; simulatedCosts?: () => boolean; limits?: QuotaLimits; now?: () => number; /** Quiet unless the caller passes one. */ log?: Log; /** The built web app, by path. */ web?: ReadonlyMap<string, WebFile> }
export interface WebFile { type: string; body: Buffer }
/** An answer that is not JSON. */
class Raw { readonly type: string; readonly body: Buffer | string; readonly headers: Record<string, string>; constructor(type: string, body: Buffer | string, headers: Record<string, string> = {}) { this.type = type; this.body = body; this.headers = headers; } }
interface Seen { route: string; who: Person | null; offer: string | null }
class HttpError extends Error { readonly status: number; constructor(status: number, code: string) { super(code); this.status = status; } }
export interface App extends Server { /** Moves what is due. Call it every half minute. */ sweep(): Promise<number> }

export function createApp(o: AppOptions): App {
  const now = o.now ?? Date.now, limits = o.limits ?? { maxCallsPerDay: 200, maxMicroUsdPerDay: 1_000_000 }, simulated = o.simulatedCosts ?? (() => true), log = o.log ?? (() => {});
  const hasher = new PasswordHasher(), tokens = new TokenSigner(o.secret, now), codes = new HandoverCodes(o.secret);
  const quotaFor = (s: DbScope) => new PgQuotaStore(o.pools.ai, s, limits, simulated);
  const offers = new OfferService({ pools: o.pools, codes, now, gateway: o.gateway, quotaFor });

  /** The token says who and where. The role and the branch are read from the database on every request. */
  async function person(req: IncomingMessage): Promise<Person & { name: string }> {
    const t = tokens.verify((req.headers.authorization ?? '').replace(/^Bearer /, ''));
    if (!t) throw new HttpError(401, 'sign_in_needed');
    const wide = { tenantId: t['tenantId']!, regionId: t['regionId']!, countryCode: t['countryCode']!, orgPath: t['orgPath']!, userId: t['userId']! };
    const p = await withScope(o.pools.app, wide, async (c) => (await c.query<{ role: Role; org_path: string; display_name: string }>('SELECT role, org_path::text, display_name FROM people WHERE id = $1 AND anonymized_at IS NULL', [wide.userId])).rows[0]);
    if (!p) throw new HttpError(401, 'sign_in_needed');
    return { scope: { ...wide, orgPath: p.org_path }, role: p.role, name: p.display_name };
  }
  /** Ten wrong passwords for one login, then a wait. Held in memory, so each process counts for itself. */
  const misses = new Map<string, { n: number; until: number }>(), LIMIT = 10, WAIT = 15 * 60_000;
  async function signIn(body: unknown) {
    const b = parseBranchSession(body), at = b && (await o.pools.app.query<{ tenant_id: string; region_id: string; country_code: string }>('SELECT * FROM branch_for_sign_in($1)', [b.branch.trim().toLowerCase()])).rows[0];
    // An unknown branch goes on like an unknown login, so the answer does not say which one was wrong.
    const s = b ? { tenantId: at?.tenant_id ?? NOBODY, regionId: at?.region_id ?? NOBODY, countryCode: at?.country_code ?? 'XX', login: b.login.trim().toLowerCase(), password: b.password } : parseSession(body);
    if (!s) throw new HttpError(400, 'not_valid');
    const key = `${s.tenantId} ${s.login}`, seen = misses.get(key);
    if (seen && seen.until > now() && seen.n >= LIMIT) throw new HttpError(429, 'too_many_tries');
    const root = s.countryCode.toLowerCase();
    const p = await withScope(o.pools.app, { ...s, orgPath: root, userId: NOBODY }, async (c) => (await c.query<{ id: string; org_path: string; password_hash: string | null }>('SELECT id, org_path::text, password_hash FROM people WHERE login = $1', [s.login])).rows[0]);
    // An unknown login still costs one hash, so the answer time does not reveal it.
    const ok = p?.password_hash ? await hasher.verify(p.password_hash, s.password) : (await hasher.hash(s.password), false);
    if (!p || !ok) {
      if (misses.size > 10_000) misses.clear();
      misses.set(key, { n: seen && seen.until > now() ? seen.n + 1 : 1, until: now() + WAIT });
      throw new HttpError(401, 'sign_in_failed');
    }
    misses.delete(key);
    return { token: tokens.sign({ userId: p.id, tenantId: s.tenantId, regionId: s.regionId, countryCode: s.countryCode, orgPath: p.org_path }, 8 * 3600) };
  }

  async function route(req: IncomingMessage, seen: Seen): Promise<[number, unknown]> {
    const { pathname, searchParams: q } = new URL(req.url ?? '/', 'http://localhost'), parts = pathname.split('/').filter(Boolean), at = `${req.method} /${parts.map((p, i) => (parts[1] === 'offers' && i === 2 ? ':id' : p)).join('/')}`;
    if (at === 'GET /healthz') { seen.route = at; return [200, { ok: true }]; }
    if (at === 'GET /readyz') { seen.route = at; return ready(); }
    const file = req.method === 'GET' ? o.web?.get(pathname) : undefined;
    if (file) { seen.route = `GET ${pathname}`; return [200, new Raw(file.type, file.body, WEB_HEADERS)]; }
    if (at === 'POST /v1/sessions') { seen.route = at; return [201, await signIn(await json(req))]; }
    const who = await person(req);
    seen.who = who;
    if (parts[1] === 'offers' && isUuid(parts[2] ?? '')) seen.offer = parts[2]!;
    if (ROUTES.has(at)) seen.route = at;
    switch (at) {
      case 'GET /v1/me': return [200, { id: who.scope.userId, name: who.name, role: who.role, country: who.scope.countryCode, now: new Date(now()).toISOString(), place: await offers.place(who), reader: simulated() ? 'offline' : 'live' }];
      case 'GET /v1/offers': {
        const before = q.get('before');
        if (before !== null && !/^\d{4}-\d\d-\d\dT[\d:.]{8,12}Z_[0-9a-f-]{36}$/.test(before)) throw new HttpError(400, 'not_valid');
        const r = await offers.list(who, q.get('state') !== 'closed', before);
        return [200, { offers: r.offers.map(view), next: r.next, now: new Date(now()).toISOString() }];
      }
      case 'GET /v1/totals': case 'GET /v1/offers.csv': {
        if (who.role !== 'dispatcher' && who.role !== 'admin') throw new HttpError(403, 'role_not_permitted');
        const days = Number(q.get('days') ?? 14);
        if (!Number.isInteger(days) || days < 1 || days > 92) throw new HttpError(400, 'not_valid');
        if (at === 'GET /v1/totals') return [200, { days, totals: await offers.totals(who, days) }];
        const { timeZone, offers: xs } = await offers.export(who, days);
        return [200, new Raw('text/csv; charset=utf-8', exportCsv(xs, timeZone), { 'content-disposition': `attachment; filename="offers-${days}-days.csv"` })];
      }
      case 'POST /v1/offers': {
        if (who.role !== 'donor' && who.role !== 'dispatcher') throw new HttpError(403, 'role_not_permitted');
        const input = parseOffer(await json(req));
        if (!input) throw new HttpError(400, 'not_valid');
        const r = await offers.submit(who, input);
        return [r.created ? 201 : 200, { offer: r.offer && view(r.offer), trace: r.trace, ...(r.offer ? {} : { reason: 'not_an_offer' }) }];
      }
      case 'GET /v1/offers/:id': return [200, { offer: view(await mine(who, parts[2]!)) }];
      case 'GET /v1/offers/:id/handover-code': {
        const offer = await mine(who, parts[2]!);
        if (who.role !== 'donor') throw new HttpError(403, 'role_not_permitted');
        const code = offers.revealCode(offer);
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
        const body = await json(req), cmd = parseCommand(body, { userId: who.scope.userId, role: who.role, at: new Date(now()).toISOString() });
        if (!cmd) {
          const type = (body as { type?: unknown } | null)?.type;
          await offers.refused(who, parts[2]!, isCommand(type) ? type : 'unknown', 'not_valid');
          throw new HttpError(400, 'not_valid');
        }
        // Someone who may not see the offer may not move it either, and the refusal shows them nothing of it.
        // Taking a run is let through, so that a volunteer who was a second late reads that someone else has it.
        if (cmd.type !== 'claim' && !canSee(offer, who.role, who.scope.userId)) { await offers.refused(who, parts[2]!, cmd.type, 'role_not_permitted'); throw new HttpError(403, 'role_not_permitted'); }
        const r = await offers.command(who, parts[2]!, cmd);
        if (!r) throw new HttpError(404, 'not_found');
        if (r.ok) return [200, { offer: view(r.offer) }];
        await offers.refused(who, parts[2]!, cmd.type, r.error.code);
        return [r.error.code === 'role_not_permitted' ? 403 : 409, { error: r.error.code, detail: r.error.detail ?? {}, ...(canSee(r.offer, who.role, who.scope.userId) ? { offer: view(r.offer) } : {}) }];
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
  /** Up is not the same as able to work. A container that is not ready gets no traffic, and is not restarted. */
  async function ready(): Promise<[number, unknown]> {
    try {
      const missing = await missingMigrations(o.pools.app);
      return missing.length === 0 ? [200, { ready: true }] : [503, { ready: false, reason: 'migrations_missing', missing: missing.length }];
    } catch (error) { log('not ready', { error }); return [503, { ready: false, reason: 'database' }]; }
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
    // The route is logged as a pattern and the offer by its id. A raw address could hold anything a caller typed.
    res.on('finish', () => log('request', { trace_id: trace, method: req.method, route: seen.route, status: res.statusCode, ms: Math.round(performance.now() - started), tenant_id: seen.who?.scope.tenantId, user_id: seen.who?.scope.userId, role: seen.who?.role, offer_id: seen.offer }));
    route(req, seen).then(([status, body]) => send(res, status, body), (error: unknown) => {
      if (error instanceof HttpError) return send(res, error.status, { error: error.message });
      if (error instanceof BusyError) return send(res, 503, { error: 'busy' });
      log('request failed', { trace_id: trace, route: seen.route, error });
      return send(res, 500, { error: 'internal', trace_id: trace });
    });
  });
  return Object.assign(server, { sweep: () => offers.sweep((offer_id, error) => log('timer could not move an offer', { offer_id, error })) });
}
/** The page may load its own files, talk to its own server, and nothing else. */
const WEB_HEADERS = { 'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; font-src data:; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'", 'referrer-policy': 'no-referrer', 'cache-control': 'no-cache' };
const ROUTES = new Set(['GET /v1/me', 'GET /v1/offers', 'GET /v1/totals', 'GET /v1/offers.csv', 'POST /v1/offers', 'GET /v1/offers/:id', 'GET /v1/offers/:id/handover-code', 'GET /v1/offers/:id/audit', 'POST /v1/offers/:id/commands', 'GET /v1/quota', 'GET /v1/policy-pack']);
/** The code hash is never sent out, not even to the volunteer. */
function view(o: Offer) { const { handover, ...rest } = o; return { ...rest, handover: handover && { attempts: handover.attempts, locked: handover.locked, counts: handover.counts, at: handover.at } }; }
function send(res: ServerResponse, status: number, body: unknown): void {
  if (body instanceof Raw) { res.writeHead(status, { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-type': body.type, ...body.headers }).end(body.body); return; }
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }).end(JSON.stringify(body)); }
async function json(req: IncomingMessage): Promise<unknown> {
  const parts: Buffer[] = []; let size = 0;
  for await (const p of req as AsyncIterable<Buffer>) { size += p.length; if (size > 100_000) throw new HttpError(413, 'too_large'); parts.push(p); }
  try { return JSON.parse(Buffer.concat(parts).toString('utf8')); } catch { throw new HttpError(400, 'not_json'); }
}
