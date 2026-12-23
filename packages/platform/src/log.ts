export type Log = (msg: string, fields?: Record<string, unknown>) => void;

/** Fields that can hold what a person wrote, who they are, or a way in. */
const PRIVATE = /^(?:message|text|note|photos?|name|display_?name|phone.*|email|login|password.*|secret|token|authorization|cookie|code|lat|lng|address|evidence|detail)$/i;
const PATTERNS: [RegExp, string][] = [
  [/\bBearer\s+\S+/gi, '[token]'], [/\bsk-[\w-]{8,}/g, '[key]'], [/\b[\w-]{20,}\.[\w-]{20,}(?:\.[\w-]+)?\b/g, '[token]'], [/:\/\/[^/\s@]+@/g, '://[login]@'],
  [/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[email]'], [/\+?[0-9٠-٩](?:[\s().-]?[0-9٠-٩]){8,}/g, '[phone]'],
];
const UUID = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi, INSTANT = /\d{4}-\d\d-\d\dT[\d:.]+Z/g;

/** Ids and times look a little like phone numbers, so they are set aside first. */
function clean(s: string): string {
  const kept: string[] = [], keep = (x: string) => `\u0000${String.fromCharCode(0xe000 + kept.push(x) - 1)}\u0000`;
  const t = PATTERNS.reduce((a, [p, to]) => a.replace(p, to), s.slice(0, 2000).replace(UUID, keep).replace(INSTANT, keep));
  return t.replace(/\u0000(.)\u0000/g, (_, c: string) => kept[c.charCodeAt(0) - 0xe000]!);
}
export function scrub(v: unknown, depth = 0): unknown {
  if (typeof v === 'string') return clean(v);
  if (v instanceof Error) {
    // A database error can quote the row it refused, so only its kind, its code and where it happened are kept.
    const e = v as Error & { code?: unknown; constraint?: unknown };
    return { kind: e.name, sqlstate: e.code, constraint: e.constraint, at: (e.stack ?? '').split('\n').filter((l) => /^\s+at /.test(l)).slice(0, 8).map((l) => l.trim()) };
  }
  if (Array.isArray(v)) return depth > 4 ? '[deep]' : v.slice(0, 50).map((x) => scrub(x, depth + 1));
  if (v !== null && typeof v === 'object') return depth > 4 ? '[deep]' : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, PRIVATE.test(k) && x !== null && x !== undefined ? '[private]' : scrub(x, depth + 1)]));
  return v;
}
/** One JSON object on one line. `level` is error when the line carries an error. */
export function jsonLog(write: (line: string) => void = (l) => { process.stdout.write(`${l}\n`); }, now: () => number = Date.now): Log {
  return (msg, fields = {}) => write(JSON.stringify({ time: new Date(now()).toISOString(), level: fields['error'] ? 'error' : 'info', msg, ...(scrub(fields) as object) }));
}
/** Takes over the caller's W3C trace id when it is well formed, so one id follows a request through every service. */
export function traceId(header: string | string[] | undefined, fresh: () => string): string {
  const id = typeof header === 'string' ? /^00-([0-9a-f]{32})-[0-9a-f]{16}-[0-9a-f]{2}$/.exec(header)?.[1] : undefined;
  return id && !/^0+$/.test(id) ? id : fresh();
}
