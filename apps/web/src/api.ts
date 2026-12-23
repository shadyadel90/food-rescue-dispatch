import type { Command, Offer, Role, Status } from '@frd/domain';

export interface Account { id: string; name: string; login: string | null; role: Role; branch: string; closed: boolean; mustChange: boolean; you: boolean }
interface Party { id: string; name: string; lat: number; lng: number }
export interface Branch { path: string; code: string | null; people: number; donor: Party | null; receiver: (Party & { closes: string | null; nonprofit: boolean | null }) | null }
export interface AdminEntry { at: string; action: string; actorId: string | null; delta: Record<string, unknown> }
type BranchBody = { donor: Omit<Party, 'id'>; receiver: Omit<Party, 'id'> & { closes: string; nonprofit: boolean | null } };
export interface Me { id: string; name: string; role: Role; country: string; branch: string; mustChange: boolean; parties: Record<string, string>; now: string; place: { timeZone: string; donor: string; receiver: string; closes: string | null; pickupAt: string; dropoffAt: string; meters: number }; reader: 'offline' | 'live' }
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
  /** `seen` is the version of the facts on the screen. The server refuses a judgement about older ones. */
  command: async (id: string, c: Command | { type: 'claim' | 'reissueCode' }, seen: number) => (await json<{ offer: Offer }>('POST', `/v1/offers/${id}/commands`, { ...c, seen })).offer,
  code: async (id: string) => (await json<{ code: string }>('GET', `/v1/offers/${id}/handover-code`)).code,
  totals: async () => (await json<{ totals: { day: string; status: Status; n: number }[] }>('GET', '/v1/totals?days=14')).totals,
  ownPassword: (old: string, fresh: string) => json('POST', '/v1/me/password', { old, fresh }),
  people: async () => (await json<{ people: Account[] }>('GET', '/v1/admin/people')).people,
  addPerson: (p: { name: string; login: string; role: Role; branch: string }) => json<{ id: string; password: string }>('POST', '/v1/admin/people', p),
  changePerson: (id: string, p: { name?: string; role?: Role; branch?: string; closed?: boolean }) => json('PATCH', `/v1/admin/people/${id}`, p),
  newPassword: async (id: string) => (await json<{ password: string }>('POST', `/v1/admin/people/${id}/password`)).password,
  branches: async () => (await json<{ branches: Branch[] }>('GET', '/v1/admin/branches')).branches,
  addBranch: async (b: BranchBody & { code: string }) => (await json<{ path: string }>('POST', '/v1/admin/branches', b)).path,
  changeBranch: (path: string, b: BranchBody) => json('PATCH', `/v1/admin/branches/${path}`, b),
  changes: async () => (await json<{ entries: AdminEntry[] }>('GET', '/v1/admin/log')).entries,
  csv: async () => (await ask('GET', '/v1/offers.csv?days=14')).blob(),
};
