const HOUR = 3_600_000;
const fmtCache = new Map<string, Intl.DateTimeFormat>();
function fmt(timeZone: string): Intl.DateTimeFormat {
  let f = fmtCache.get(timeZone);
  if (!f) fmtCache.set(timeZone, (f = new Intl.DateTimeFormat('en-CA', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })));
  return f;
}
export interface LocalParts { date: string; hour: number; minute: number }
export function localParts(iso: string, timeZone: string): LocalParts {
  const p = Object.fromEntries(fmt(timeZone).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return { date: `${p['year']}-${p['month']}-${p['day']}`, hour: Number(p['hour']), minute: Number(p['minute']) };
}
/** Wall-clock time in a zone to a UTC instant. Two passes settle the offset around clock changes. */
export function zonedToUtc(date: string, hour: number, minute: number, timeZone: string): string {
  const want = Date.parse(`${date}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00.000Z`);
  let t = want;
  for (let i = 0; i < 2; i++) {
    const l = localParts(new Date(t).toISOString(), timeZone);
    t += want - Date.parse(`${l.date}T${String(l.hour).padStart(2, '0')}:${String(l.minute).padStart(2, '0')}:00.000Z`);
  }
  return new Date(t).toISOString();
}
export const addDays = (date: string, n: number): string => new Date(Date.parse(`${date}T12:00:00Z`) + n * 24 * HOUR).toISOString().slice(0, 10);
export const addMinutes = (iso: string, n: number): string => new Date(Date.parse(iso) + n * 60_000).toISOString();

export type DayRef = 'today' | 'yesterday' | 'last_night';
const SMALL_HOURS_END = 4;

/** Needs a day and an hour. Between midnight and 4 AM people mix up days, so the answer is "ask". */
export function resolveBakeTime(day: DayRef | null, hour: number | null, minute: number | null, capturedAt: string, timeZone: string): { at: string | null; ambiguous: boolean } {
  if (day === null) return { at: null, ambiguous: false };
  const now = localParts(capturedAt, timeZone);
  if (now.hour < SMALL_HOURS_END) return { at: null, ambiguous: true };
  if (hour === null) return { at: null, ambiguous: day === 'last_night' };
  const back = day === 'today' || (day === 'last_night' && hour < SMALL_HOURS_END) ? 0 : 1;
  return { at: zonedToUtc(addDays(now.date, -back), hour, minute ?? 0, timeZone), ambiguous: false };
}
