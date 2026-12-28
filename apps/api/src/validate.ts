import { validate, type JsonSchema } from '@frd/ai';
import { ALLERGENS, CLOSE_REASONS, DESTINATION_TYPES, FILLINGS, FOOD_KINDS, ITEM_CODES, KEPT_AS, SOURCE_TYPES, SPOILAGE, UNITS, type Command, type FoodKind, type LineFacts, type PhotoObservation, type PlaceType, type Role } from '@frd/domain';

const obj = (properties: Record<string, JsonSchema>, optional: string[] = []): JsonSchema => ({ type: 'object', properties, required: Object.keys(properties).filter((k) => !optional.includes(k)), additionalProperties: false });
const nul = (s: JsonSchema): JsonSchema => ({ anyOf: [s, { type: 'null' }] });
const text = (maxLength: number): JsonSchema => ({ type: 'string', maxLength });
const pick = (e: readonly string[]): JsonSchema => ({ type: 'string', enum: e });
const list = (e: readonly string[]): JsonSchema => ({ type: 'array', items: pick(e), maxItems: 20 });
const bool: JsonSchema = { type: 'boolean' }, count: JsonSchema = { type: 'integer', minimum: 0, maximum: 100_000 };

const LINE = obj({
  lineId: text(20), itemCode: nul(pick(ITEM_CODES)), quantity: nul(count), unit: nul(pick(UNITS)), fillings: nul(list(FILLINGS)), needsChilling: nul(bool), bakedAt: nul(text(40)),
  printedDate: nul({ anyOf: [obj({ kind: pick(['use_by', 'best_before', 'unspecified']), date: text(10) }), obj({ kind: pick(['unreadable']), date: { type: 'null' } })] }),
  allergens: nul(list(ALLERGENS)), allergenCheckExhausted: bool, packaged: nul(bool), packagingDamaged: nul(bool), leftUnattended: nul(bool), servedBefore: nul(bool), homeMade: nul(bool), spoilage: nul(list(SPOILAGE)),
  qualityInspection: nul(obj({ ok: bool })),
  // An app that has not learned these yet leaves them out, and the rules then hold the food that needs them.
  keptAs: nul(pick(KEPT_AS)), tempC: nul({ type: 'number', minimum: -60, maximum: 150 }), tempAt: nul(text(40)), minutesOut: nul({ type: 'integer', minimum: 0, maximum: 100_000 }), review: nul(obj({ ok: bool, by: text(80), at: text(40) }, ['by', 'at'])),
}, ['keptAs', 'tempC', 'tempAt', 'minutesOut', 'review']);
/** Every command a person may send. Unknown types and unknown fields are refused, so there is no place for an "override". */
const COMMANDS: Partial<Record<Command['type'], JsonSchema>> = {
  confirmFacts: obj({ type: text(20), lines: { type: 'array', items: LINE, maxItems: 8 } }),
  resolveWarning: obj({ type: text(20), warningId: text(20), finding: pick(['confirmed', 'not_present', 'corrected']) }, ['finding']),
  approve: obj({ type: text(20) }), claim: obj({ type: text(20) }), releaseClaim: obj({ type: text(20) }), reissueCode: obj({ type: text(20) }), cancel: obj({ type: text(20) }),
  charityRespond: obj({ type: text(20), answer: pick(['accept_all', 'accept_part', 'decline']), quantities: { type: 'object' } }, ['quantities']),
  setDestination: obj({ type: text(20), destinationId: text(40) }),
  handover: obj({ type: text(20), code: text(8), counts: { type: 'object' }, spoilage: list(SPOILAGE), packagingDamaged: bool }),
  receive: obj({ type: text(20), result: pick(['received', 'rejected']) }),
  closeUnconfirmed: obj({ type: text(20), reason: pick(CLOSE_REASONS) }),
};
/** The refusal log keeps the name of a command, so only a name from this list goes in, and the one people try most. */
export const isCommand = (t: unknown): t is string => typeof t === 'string' && (t === 'override' || Object.hasOwn(COMMANDS, t));
const isInstant = (s: string) => /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{3})?Z$/.test(s) && !Number.isNaN(Date.parse(s));
const isDate = (s: string) => /^\d{4}-\d\d-\d\d$/.test(s) && !Number.isNaN(Date.parse(s));
const counts = (v: unknown) => v === undefined || Object.entries(v as object).every(([k, n]) => /^l\d{1,2}$/.test(k) && Number.isInteger(n) && (n as number) >= 0);

/** The version of the facts that was on the screen travels beside the command. Anything but a whole number stays in place and is refused as an unknown field. */
export function takeSeen(b: unknown): { seen?: number; rest: unknown } {
  const { seen, ...rest } = (b ?? {}) as Record<string, unknown>;
  return Number.isInteger(seen) && (seen as number) >= 0 ? { seen: seen as number, rest } : { rest: b };
}
export function parseCommand(b: unknown, by: { userId: string; role: string; at: string }): Command | null {
  const type = (b as { type?: unknown } | null)?.type;
  const schema = typeof type === 'string' && Object.hasOwn(COMMANDS, type) ? COMMANDS[type as Command['type']] : undefined;
  if (!schema) return null;
  const plain = b as Record<string, unknown>;
  // The two maps have free keys, which the small validator does not describe, so they are checked on their own.
  if (validate({ ...plain, ...(plain['quantities'] ? { quantities: {} } : {}), ...(plain['counts'] ? { counts: {} } : {}) }, schema).length > 0 || !counts(plain['quantities']) || !counts(plain['counts'])) return null;
  if (type === 'confirmFacts') {
    const lines = plain['lines'] as (LineFacts & { qualityInspection: { ok: boolean } | null; review?: { ok: boolean; by?: string } | null })[];
    const ok = lines.length > 0 && new Set(lines.map((l) => l.lineId)).size === lines.length && lines.every((l) => /^l\d{1,2}$/.test(l.lineId) && (l.bakedAt === null || isInstant(l.bakedAt)) && (!l.tempAt || isInstant(l.tempAt)) && (!l.printedDate?.date || isDate(l.printedDate.date)));
    if (!ok) return null;
    // Only a dispatcher's quality check or review counts, and the server signs it, not the request.
    // A review that comes back with a name on it is an old one. The facts are being stated again, so somebody has to look again.
    const signed = (x: { ok: boolean; by?: string } | null | undefined) => (x && !x.by && by.role === 'dispatcher' ? { by: by.userId, at: by.at, ok: x.ok } : null);
    return { type, lines: lines.map((l) => ({ ...l, qualityInspection: signed(l.qualityInspection), review: signed(l.review) })) };
  }
  if (type === 'setDestination' && !isUuid(plain['destinationId'] as string)) return null;
  if (type === 'claim' || type === 'reissueCode') return { type, codeHash: '' };
  return plain as unknown as Command;
}
const OFFER = obj({ clientKey: text(80), message: text(4000), photos: { type: 'array', maxItems: 3, items: obj({ photoId: text(40), kind: pick(['label', 'product', 'note']), text: nul(text(1000)), readable: bool, count: nul(count), suspectedSpoilage: list(SPOILAGE) }) } });
export const parseOffer = (b: unknown): { clientKey: string; message: string; photos: PhotoObservation[] } | null => (validate(b, OFFER).length === 0 && (b as { clientKey: string }).clientKey.length >= 8 ? (b as { clientKey: string; message: string; photos: PhotoObservation[] }) : null);
const ROLES = ['donor', 'dispatcher', 'volunteer', 'charity', 'admin'] as const, PATH = /^[A-Za-z0-9_]{1,40}(\.[A-Za-z0-9_]{1,40}){0,8}$/, LOGIN = /^[a-z0-9][a-z0-9._-]{2,39}$/i, CODE = /^[a-z0-9][a-z0-9-]{1,39}$/;
const number = (minimum: number, maximum: number): JsonSchema => ({ type: 'number', minimum, maximum });
export interface PersonInput { name: string; login: string; role: Role; branch: string; /** For a donor or charity person: the place they belong to. */ place?: string }
export interface PersonChange { name?: string; role?: Role; branch?: string; place?: string; closed?: boolean }
export interface BranchInput { code: string; donor: { name: string; lat: number; lng: number }; receiver: { name: string; lat: number; lng: number; closes: string; nonprofit: boolean | null } }
const named = (s: unknown) => typeof s === 'string' && s.trim().length > 0 && !/[\u0000-\u001f\u007f]/.test(s);
const PERSON = obj({ name: text(80), login: text(40), role: pick(ROLES), branch: text(200), place: text(40) }, ['place']), CHANGE = obj({ name: text(80), role: pick(ROLES), branch: text(200), place: text(40), closed: bool }, ['name', 'role', 'branch', 'place', 'closed']);
const placed = (p: { place?: string }) => p.place === undefined || isUuid(p.place);
const PLACE = { name: text(120), lat: number(-90, 90), lng: number(-180, 180) }, SIDES = { donor: obj(PLACE), receiver: obj({ ...PLACE, closes: text(5), nonprofit: nul(bool) }) };
export const parsePerson = (b: unknown): PersonInput | null => { const p = b as PersonInput; return validate(b, PERSON).length === 0 && named(p.name) && LOGIN.test(p.login) && PATH.test(p.branch) && placed(p) ? p : null; };
export const parsePersonChange = (b: unknown): PersonChange | null => { const p = b as PersonChange; return validate(b, CHANGE).length === 0 && Object.keys(p).length > 0 && (p.name === undefined || named(p.name)) && (p.branch === undefined || PATH.test(p.branch)) && placed(p) ? p : null; };
const sides = (b: Omit<BranchInput, 'code'>) => named(b.donor.name) && named(b.receiver.name) && /^([01]\d|2[0-3]):[0-5]\d$/.test(b.receiver.closes);
export const parseBranch = (b: unknown): BranchInput | null => (validate(b, obj({ code: text(40), ...SIDES })).length === 0 && CODE.test((b as BranchInput).code) && sides(b as BranchInput) ? (b as BranchInput) : null);
export const parseBranchChange = (b: unknown): Omit<BranchInput, 'code'> | null => (validate(b, obj(SIDES)).length === 0 && sides(b as BranchInput) ? (b as BranchInput) : null);
/** A source has no hours and no list of foods. Only a destination is asked for them. */
export interface PlaceInput { kind: 'donor' | 'receiver'; type: PlaceType; name: string; branch: string; lat: number; lng: number; accepts: FoodKind[]; opens: string | null; closes: string | null; nonprofit: boolean | null }
export type PlaceChange = Omit<PlaceInput, 'kind' | 'branch'> & { closed: boolean };
const ABOUT = { type: pick([...SOURCE_TYPES, ...DESTINATION_TYPES]), ...PLACE, accepts: list(FOOD_KINDS), opens: nul(text(5)), closes: nul(text(5)), nonprofit: nul(bool) };
const HOUR = /^([01]\d|2[0-3]):[0-5]\d$/, isSource = (t: PlaceType) => (SOURCE_TYPES as readonly string[]).includes(t);
const fitting = (p: Omit<PlaceInput, 'kind' | 'branch'>) => named(p.name) && (isSource(p.type) ? p.accepts.length === 0 && p.opens === null && p.closes === null && p.nonprofit === null
  : p.closes !== null && HOUR.test(p.closes) && (p.opens === null || (HOUR.test(p.opens) && p.opens < p.closes)));
export const parsePlace = (b: unknown): PlaceInput | null => { const p = b as PlaceInput; return validate(b, obj({ kind: pick(['donor', 'receiver']), branch: text(200), ...ABOUT })).length === 0 && PATH.test(p.branch) && fitting(p) && isSource(p.type) === (p.kind === 'donor') ? p : null; };
export const parsePlaceChange = (b: unknown): PlaceChange | null => (validate(b, obj({ ...ABOUT, closed: bool })).length === 0 && fitting(b as PlaceChange) ? (b as PlaceChange) : null);
/** A whole number and nothing else, so there is no box for a name. */
export const parseServed = (b: unknown): number | null => (validate(b, obj({ people: { type: 'integer', minimum: 0, maximum: 10_000 } })).length === 0 ? (b as { people: number }).people : null);
export const isPath = (s: string) => PATH.test(s);
const OWN = obj({ old: text(200), fresh: text(200) });
/** Twelve characters or more, and no rule about which. Length is what helps. */
export const parseOwnPassword = (b: unknown): { old: string; fresh: string } | null => (validate(b, OWN).length === 0 && (b as { fresh: string }).fresh.length >= 12 ? (b as { old: string; fresh: string }) : null);
/** Very common passwords of twelve characters or more, written without spaces, dots, dashes and underscores. */
const COMMON = new Set(['password12', 'password123', 'password1234', 'password12345', 'password123456', 'passw0rd1234', 'p@ssword1234', 'p@ssw0rd1234', 'mypassword12', 'mypassword123', 'changeme1234', 'changemenow1', 'letmein12345', 'letmein123456', 'welcome12345', 'welcome123456', 'iloveyou1234', 'iloveyou12345', 'administrator', 'administrator1', 'admin1234567', 'admin12345678', 'qwertyuiop12', 'qwertyuiop123', 'qwertyuiop[]', 'qwerty123456', 'qwerty1234567', '1q2w3e4r5t6y', '1qaz2wsx3edc', 'q1w2e3r4t5y6', 'zaq12wsxcde3', 'asdfghjkl123', 'asdfghjkl;\'', 'zxcvbnm12345', 'abcdefghijkl', 'abcdefghijklm', 'abcd12345678', 'abc123456789', 'a123456789012', '123456789abc', '012345678910', '123456789012', '1234567890123', '12345678901234', '123456789012345', '1234567890123456', '123456789101112', '1234567890987654321', '0987654321098', '987654321098', '987654321012', '123456654321', '112233445566', '!@#$%^&*()+', 'football1234', 'baseball1234', 'sunshine1234', 'princess1234', 'trustno12345']);
const PRODUCT = ['stillwarm', 'foodrescuedispatch', 'foodrescue'];
/** A very common password, one piece again and again, or hardly more than the login or the product's name. A real sentence may hold either. */
export function isEasyPassword(password: string, login: string): boolean {
  const plain = (s: string) => s.toLowerCase().replace(/[\s._-]/g, ''), p = plain(password), rest = [plain(login), ...PRODUCT].reduce((s, name) => s.replaceAll(name, ''), p);
  return COMMON.has(p) || /^(.*?)\1+$/.test(p) || (rest !== p && rest.length < 8);
}
const SESSION = obj({ tenantId: text(40), regionId: text(40), countryCode: text(2), login: text(80), password: text(200) });
export const isUuid = (s: string) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(s);
const BRANCH = obj({ branch: text(40), login: text(80), password: text(200) });
export const parseBranchSession = (b: unknown) => (validate(b, BRANCH).length === 0 ? (b as { branch: string; login: string; password: string }) : null);
/** Postgres reads an id in capitals as the same id, so it becomes one spelling here. Otherwise each spelling would get its own count of sign-in tries. */
export const parseSession = (b: unknown) => { const s = b as { tenantId: string; regionId: string; countryCode: string; login: string; password: string }; return validate(b, SESSION).length === 0 && isUuid(s.tenantId) && isUuid(s.regionId) && /^[A-Z]{2}$/.test(s.countryCode) ? { ...s, tenantId: s.tenantId.toLowerCase(), regionId: s.regionId.toLowerCase() } : null; };
