import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, type Db } from '../../../packages/db/test/helpers.ts';
import { lastAfternoon, sampleOffers, seedDemo } from '../src/index.ts';

let db: Db;
before(async () => { db = await freshDb(); });
after(() => db.close());
const NIGHT = Date.parse('2026-12-23T23:30:00Z');

test('sample data has every city in every kind of state, and only things that could have happened', async () => {
  const demo = await seedDemo(db.owner, 'x'), fill = () => sampleOffers({ owner: db.owner, pools: db, demo, secret: 's'.repeat(40), now: NIGHT, days: 5 }), made = await fill();
  assert.deepEqual(Object.keys(made), ['EG', 'GB', 'DE', 'US']);
  for (const [city, by] of Object.entries(made)) for (const s of ['NEEDS_INFO', 'IN_REVIEW', 'ON_HOLD', 'BLOCKED', 'OFFERED', 'ACCEPTED', 'CLAIMED', 'PICKED_UP', 'RECEIVED']) assert.ok(by[s]! > 0, `${city} ${s}`);
  const one = async (sql: string) => (await db.owner.query<{ n: number }>(sql)).rows[0]!.n;
  assert.equal(await one("SELECT count(*)::int n FROM offers o WHERE status IN ('OFFERED','ACCEPTED','CLAIMED','PICKED_UP','RECEIVED') AND NOT EXISTS (SELECT 1 FROM approvals a WHERE a.offer_id = o.id)"), 0);
  assert.equal(await one("SELECT count(*)::int n FROM offers o WHERE (o.state->'approval'->>'dispatcherId') = (o.state->'confirmedBy'->>'userId')"), 0);
  assert.equal(await one("SELECT count(*)::int n FROM offer_events WHERE at > '2026-12-23T23:30:00Z'"), 0, 'nothing happens in the future');
  assert.ok(await one('SELECT count(DISTINCT created_at::date)::int n FROM offers') >= 5);
  await assert.rejects(fill(), /already has offers/);
});

test('the sample clock starts at an afternoon that has passed, at every hour of the day', () => {
  const at = (iso: string) => new Date(lastAfternoon(Date.parse(iso))).toISOString();
  assert.equal(at('2026-12-29T00:24:00Z'), '2026-12-28T14:00:00.000Z', 'in the morning it is the one of yesterday');
  assert.equal(at('2026-12-29T13:59:59Z'), '2026-12-28T14:00:00.000Z');
  assert.equal(at('2026-12-29T14:00:00Z'), '2026-12-29T14:00:00.000Z');
  assert.equal(at('2027-01-01T03:00:00Z'), '2026-12-31T14:00:00.000Z');
});
