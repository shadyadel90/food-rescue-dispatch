import type { CardId, Command, FoodKind, Lang, Misfit, Offer, PlaceType, Role, Status, Training } from '@frd/domain';

export interface Account { id: string; name: string; login: string | null; role: Role; branch: string; place: string | null; closed: boolean; mustChange: boolean; you: boolean; /** Only where the admin has the overview too. */ overview?: boolean }
interface Party { id: string; name: string; lat: number; lng: number }
export interface Branch { path: string; code: string | null; people: number; donor: Party | null; receiver: (Party & { closes: string | null; nonprofit: boolean | null }) | null; openToJoin: boolean }
export interface AdminPlace { id: string; kind: 'donor' | 'receiver'; type: PlaceType; name: string; branch: string; lat: number; lng: number; accepts: FoodKind[]; opens: string | null; closes: string | null; nonprofit: boolean | null; closed: boolean; people: number }
export type PlaceBody = Omit<AdminPlace, 'id' | 'people' | 'closed' | 'kind' | 'branch'>;
/** A place that a dispatcher can pick, and what speaks against it. */
export interface Choice { id: string; name: string; type: PlaceType; meters: number; dropoffAt: string; closes: string | null; misfits: Misfit[]; current: boolean }
/** Offers of some days between one source and one destination. Counts only. */
export interface Count { country: string; area: string; source: string | null; destination: string | null; offers: number; delivered: number; refused: number; served: number | null; waiting: number }
export interface Operations { now: string; more: boolean;
  open: { id: string; status: Status; area: string | null; source: string; destination: string | null; holder: 'source' | 'volunteer' | 'destination'; person: string | null; since: string; late: 'receipt' | 'due' | null }[];
  received: { id: string; area: string | null; source: string; destination: string; person: string | null; at: string; served: number | null }[] }
export type NoteKind = 'look' | 'approve' | 'receipt' | 'answer' | 'receive' | 'run' | 'handover' | 'joining';
export interface Inbox { unread: number; notes: { id: string; kind: NoteKind; offer: string | null; request: string | null; at: string; read: boolean }[] }
export interface Area { code: string; country: string; practice?: true }
export type Wants = 'volunteer' | 'source' | 'destination';
export type Refusal = 'not_needed' | 'not_known' | 'twice' | 'other';
/** What somebody wrote about a place. An admin makes the place. */
export interface PlaceNote { type: PlaceType; name: string; where: string }
export interface Application { area: string; wants: Wants; place: PlaceNote | null; at: string; state: 'waiting' | 'approved' | 'refused'; decidedAt: string | null; reason: Refusal | null }
export interface AdminApplication extends Application { id: string; name: string; login: string | null; branch: string; trained: boolean }
export type Decision = { decision: 'refuse'; reason: Refusal } | { decision: 'approve'; placeId?: string; place?: PlaceBody };
export interface AdminEntry { at: string; action: string; actorId: string | null; delta: Record<string, unknown> }
type BranchBody = { donor: Omit<Party, 'id'>; receiver: Omit<Party, 'id'> & { closes: string; nonprofit: boolean | null } };
export interface Me { id: string; name: string; role: Role; country: string; branch: string; mustChange: boolean; parties: Record<string, string>; /** An admin has not said yet where this person belongs. */ noPlace?: true; /** The key to ask this browser for a push address with. Missing while push is off. */ push?: string; /** May see the counts of the whole organisation. */ overview?: true; /** This is a practice area, with these made-up people in it. */ practice?: { partners: string[] }; now: string; place: { timeZone: string; donor: string; receiver: string; closes: string | null; pickupAt: string; dropoffAt: string; meters: number; /** Only where there are several destinations. */ several?: { type: PlaceType } }; reader: 'offline' | 'live' }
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
  me: () => json<Me | { role: 'applicant'; now: string; practice?: { partners: string[] } }>('GET', '/v1/me'),
  areas: async () => (await json<{ areas: Area[] }>('GET', '/v1/join/areas')).areas,
  join: (p: { area: string; wants: Wants; name: string; login: string; password: string; place?: PlaceNote }) => json('POST', '/v1/join', p),
  application: async () => (await json<{ application: Application }>('GET', '/v1/me/application')).application,
  training: () => json<{ passed: boolean; training: Training }>('GET', '/v1/me/training'),
  answer: (version: string, answers: Partial<Record<CardId, number>>) => json<{ passed: boolean; wrong: CardId[] }>('POST', '/v1/me/training', { version, answers }),
  list: (state: 'open' | 'closed', before?: string) => json<{ offers: Offer[]; next: string | null; now: string }>('GET', `/v1/offers?state=${state}${before ? `&before=${encodeURIComponent(before)}` : ''}`),
  one: async (id: string) => (await json<{ offer: Offer }>('GET', `/v1/offers/${id}`)).offer,
  submit: (clientKey: string, message: string) => json<{ offer: Offer | null }>('POST', '/v1/offers', { clientKey, message, photos: [] }),
  /** `seen` is the version of the facts on the screen. The server refuses a judgement about older ones. */
  command: async (id: string, c: Command | { type: 'claim' | 'reissueCode' | 'reissueArrivalCode' }, seen: number) => (await json<{ offer: Offer }>('POST', `/v1/offers/${id}/commands`, { ...c, seen })).offer,
  destinations: async (id: string) => (await json<{ destinations: Choice[] }>('GET', `/v1/offers/${id}/destinations`)).destinations,
  served: async (id: string, people: number) => (await json<{ offer: Offer }>('POST', `/v1/offers/${id}/served`, { people })).offer,
  code: async (id: string) => (await json<{ code: string }>('GET', `/v1/offers/${id}/handover-code`)).code,
  arrivalCode: async (id: string) => (await json<{ code: string }>('GET', `/v1/offers/${id}/arrival-code`)).code,
  totals: async () => (await json<{ totals: { day: string; status: Status; n: number }[] }>('GET', '/v1/totals?days=14')).totals,
  inbox: () => json<Inbox>('GET', '/v1/inbox'),
  readNotes: (ids: string[]) => json<Inbox>('POST', '/v1/inbox/read', { ids }),
  saveDevice: (d: { endpoint: string; keys: Record<string, string>; lang: Lang }) => json('POST', '/v1/me/push', d),
  removeDevice: (endpoint: string) => json('DELETE', '/v1/me/push', { endpoint }),
  operations: () => json<Operations>('GET', '/v1/operations'),
  overview: async (days: number) => (await json<{ counts: Count[] }>('GET', `/v1/overview?days=${days}`)).counts,
  ownPassword: (old: string, fresh: string) => json('POST', '/v1/me/password', { old, fresh }),
  people: async () => (await json<{ people: Account[] }>('GET', '/v1/admin/people')).people,
  addPerson: (p: { name: string; login: string; role: Role; branch: string; place?: string }) => json<{ id: string; password: string }>('POST', '/v1/admin/people', p),
  changePerson: (id: string, p: { name?: string; role?: Role; branch?: string; place?: string; closed?: boolean }) => json('PATCH', `/v1/admin/people/${id}`, p),
  newPassword: async (id: string) => (await json<{ password: string }>('POST', `/v1/admin/people/${id}/password`)).password,
  setOverview: (id: string, allowed: boolean) => json('POST', `/v1/admin/people/${id}/overview`, { allowed }),
  branches: async () => (await json<{ branches: Branch[] }>('GET', '/v1/admin/branches')).branches,
  addBranch: async (b: BranchBody & { code: string }) => (await json<{ path: string }>('POST', '/v1/admin/branches', b)).path,
  changeBranch: (path: string, b: BranchBody) => json('PATCH', `/v1/admin/branches/${path}`, b),
  places: async () => (await json<{ places: AdminPlace[] }>('GET', '/v1/admin/places')).places,
  addPlace: async (p: PlaceBody & Pick<AdminPlace, 'kind' | 'branch'>) => (await json<{ id: string }>('POST', '/v1/admin/places', p)).id,
  changePlace: (id: string, p: PlaceBody & { closed: boolean }) => json('PATCH', `/v1/admin/places/${id}`, p),
  applications: async () => (await json<{ applications: AdminApplication[] }>('GET', '/v1/admin/applications')).applications,
  decide: (id: string, d: Decision) => json('POST', `/v1/admin/applications/${id}`, d),
  setJoining: (path: string, open: boolean) => json('POST', `/v1/admin/branches/${path}/joining`, { open }),
  changes: async () => (await json<{ entries: AdminEntry[] }>('GET', '/v1/admin/log')).entries,
  csv: async () => (await ask('GET', '/v1/offers.csv?days=14')).blob(),
};
