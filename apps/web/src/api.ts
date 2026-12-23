import type { Command, Offer, Role, Status } from '@frd/domain';

export interface Me { id: string; name: string; role: Role; country: string; now: string; place: { timeZone: string; donor: string; receiver: string; closes: string | null; pickupAt: string; dropoffAt: string; meters: number }; reader: 'offline' | 'live' }
/** `code` is the server's word for what went wrong. "offline" means that no answer came at all. */
export class ApiError extends Error { readonly code: string; readonly status: number; readonly trace: string | null; readonly detail: Record<string, unknown>; readonly offer: Offer | null;
  constructor(code: string, status = 0, trace: string | null = null, detail: Record<string, unknown> = {}, offer: Offer | null = null) { super(code); this.code = code; this.status = status; this.trace = trace; this.detail = detail; this.offer = offer; } }

const KEY = 'frd.session';
/** Kept for this tab only, so a shared computer does not stay signed in. */
export const session = { get: () => sessionStorage.getItem(KEY), set: (t: string | null) => { if (t) sessionStorage.setItem(KEY, t); else sessionStorage.removeItem(KEY); } };

async function ask(method: string, path: string, body?: unknown): Promise<Response> {
  const token = session.get();
  let r: Response;
  try { r = await fetch(path, { method, headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(token ? { authorization: `Bearer ${token}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(30_000) }); }
  catch { throw new ApiError('offline'); }
  if (r.ok) return r;
  const b = await r.json().catch(() => ({})) as { error?: string; detail?: Record<string, unknown>; offer?: Offer };
  throw new ApiError(b.error ?? 'other', r.status, r.headers.get('x-trace-id'), b.detail, b.offer ?? null);
}
const json = async <T>(method: string, path: string, body?: unknown): Promise<T> => (await ask(method, path, body)).json() as Promise<T>;

export const api = {
  signIn: (branch: string, login: string, password: string) => json<{ token: string }>('POST', '/v1/sessions', { branch, login, password }),
  me: () => json<Me>('GET', '/v1/me'),
  list: (state: 'open' | 'closed', before?: string) => json<{ offers: Offer[]; next: string | null; now: string }>('GET', `/v1/offers?state=${state}${before ? `&before=${encodeURIComponent(before)}` : ''}`),
  one: async (id: string) => (await json<{ offer: Offer }>('GET', `/v1/offers/${id}`)).offer,
  submit: (clientKey: string, message: string) => json<{ offer: Offer | null }>('POST', '/v1/offers', { clientKey, message, photos: [] }),
  command: async (id: string, c: Command | { type: 'claim' | 'reissueCode' }) => (await json<{ offer: Offer }>('POST', `/v1/offers/${id}/commands`, c)).offer,
  code: async (id: string) => (await json<{ code: string }>('GET', `/v1/offers/${id}/handover-code`)).code,
  totals: async () => (await json<{ totals: { day: string; status: Status; n: number }[] }>('GET', '/v1/totals?days=14')).totals,
  csv: async () => (await ask('GET', '/v1/offers.csv?days=14')).blob(),
};
