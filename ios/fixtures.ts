import { writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { Gateway, MemoryQuotaStore, MockProvider } from '@frd/ai';
import { isMine, needsColleague, type Offer, type Role } from '@frd/domain';
import { createApp, sampleOffers, seedDemo } from '../apps/api/src/index.ts';
import { freshDb, type Db } from '../packages/db/test/helpers.ts';

/** What the real API answers to each role in one city, with sample data. The Swift tests decode exactly this. */
export interface Fixture { role: Role; me: { id: string }; open: Offer[]; closed: Offer[]; one: Offer | null; mine: string[]; colleague: string[]; totals: unknown[] | null }
export const ROLES = ['donor', 'dispatcher', 'charity', 'volunteer', 'admin'] as const;
export async function fixtures(db: Db, cities: [branch: string, cc: string, lang: string][] = [['london', 'gb', 'ar']], whole = false): Promise<Fixture[]> {
  const secret = 's'.repeat(40), now = () => Date.parse('2026-12-23T14:00:00Z'), demo = await seedDemo(db.owner, 'demo-password');
  await sampleOffers({ owner: db.owner, pools: db, demo, secret, now: now(), days: 1 });
  const gateway = new Gateway({ providers: [new MockProvider()], cache: null, clock: now, quota: new MemoryQuotaStore({ maxCallsPerDay: 0, maxMicroUsdPerDay: 0 }) });
  const app = createApp({ pools: db, secret, now, gateway }); await new Promise<void>((ok) => { app.listen(0, '127.0.0.1', ok); });
  const base = `http://127.0.0.1:${(app.address() as AddressInfo).port}/v1`;
  try {
    const out: Fixture[] = [];
    for (const [branch, cc, lang] of cities) for (const role of ROLES) {
      const s = await (await fetch(`${base}/sessions`, { method: 'POST', body: JSON.stringify({ branch, login: `${role}-${cc}`, password: 'demo-password' }) })).json() as { token: string };
      const get = async <T>(p: string) => (await fetch(`${base}${p}`, { headers: { authorization: `Bearer ${s.token}` } })).json() as Promise<T>;
      const me = await get<{ id: string }>('/me'), open = (await get<{ offers: Offer[] }>('/offers?state=open')).offers, closed = (await get<{ offers: Offer[] }>('/offers?state=closed')).offers;
      const pick = [...open, ...closed].find((o) => (o.ruleReport?.results ?? []).some((r) => r.outcome !== 'PASS')) ?? open[0] ?? closed[0];
      if (whole) for (const xs of [open, closed]) for (const [i, o] of xs.entries()) xs[i] = (await get<{ offer: Offer }>(`/offers/${o.id}?lang=${lang}`)).offer; // with the events, as the screen of one offer gets them
      out.push({ role, me, open, closed, one: pick ? (await get<{ offer: Offer }>(`/offers/${pick.id}?lang=${lang}`)).offer : null, mine: open.filter((o) => isMine(o, role, me.id)).map((o) => o.id), colleague: [...open, ...closed].filter((o) => needsColleague(o, me.id)).map((o) => o.id), totals: role === 'dispatcher' || role === 'admin' ? (await get<{ totals: unknown[] }>('/totals?days=14')).totals : null });
    }
    return out;
  } finally { app.closeAllConnections(); app.close(); }
}
/** Which fields there are and of what kind. Values change with every run, and this must not. */
export function shape(v: unknown, at = '', out = new Set<string>()): Set<string> {
  if (Array.isArray(v)) v.forEach((x) => shape(x, `${at}[]`, out));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) shape(x, `${at}.${/^l\d+$/.test(k) || /^[0-9a-f-]{36}$/.test(k) ? '*' : /\.(params|detail)$/.test(at) ? '?' : k}`, out);
  else out.add(`${at}: ${v === null ? 'null' : typeof v}`);
  return out;
}
export const FILE = new URL('./FoodRescueKit/Tests/FoodRescueCoreTests/Fixtures/london.json', import.meta.url);
/** npm run ios:fixtures   Writes the file again after the API has changed. */
if (import.meta.main) {
  const db = await freshDb(); writeFileSync(FILE, `${JSON.stringify(await fixtures(db), null, 1)}\n`); await db.close();
  const two = await freshDb(), all = await fixtures(two, [['london', 'gb', 'en'], ['alexandria', 'eg', 'ar']], true); await two.close();
  writeFileSync(new URL('../design/iphone-data.json', import.meta.url), `${JSON.stringify({ en: all.slice(0, 5), ar: all.slice(5) })}\n`);
  console.log('Wrote the answers of the API for the Swift tests'); }
