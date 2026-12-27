import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { Gateway, MemoryQuotaStore, MockProvider } from '@frd/ai';
import { JUDGES, type Command } from '@frd/domain';
import { withScope } from '@frd/db';
import { freshDb, type Db } from '../../../packages/db/test/helpers.ts';
import { createApp, seedDemo, type App } from '../src/index.ts';

/** The Egyptian area has four sources and four destinations. London has one of each. */
const NOW = Date.parse('2026-12-23T14:00:00Z'), PASSWORD = 'demo-password';
let db: Db, app: App, base: string, close: () => void, clock = NOW, demo: Awaited<ReturnType<typeof seedDemo>>; const ids = new Map<string, string>(), tokens = new Map<string, string>();
before(async () => {
  db = await freshDb(); demo = await seedDemo(db.owner, PASSWORD);
  const none = () => new MemoryQuotaStore({ maxCallsPerDay: 0, maxMicroUsdPerDay: 0 });
  app = createApp({ pools: db, secret: 's'.repeat(40), now: () => clock, gateway: new Gateway({ providers: [new MockProvider()], cache: null, clock: () => clock, quota: none() }) });
  const s = app.listen(0, '127.0.0.1'); await new Promise((r) => s.once('listening', r)); base = `http://127.0.0.1:${(s.address() as AddressInfo).port}`; close = () => s.close();
  for (const r of (await db.owner.query<{ login: string; place_id: string }>('SELECT login, place_id FROM people WHERE place_id IS NOT NULL')).rows) ids.set(r.login, r.place_id);
});
after(async () => { close(); await db.close(); });
const call = async (method: string, path: string, token: string | null, body?: unknown) => { const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }); return { status: r.status, body: await r.json() as any }; };
const CITY: Record<string, string> = { eg: 'alexandria', eg2: 'smouha', gb: 'london', de: 'berlin', us: 'austin' };
const as = async (login: string) => { if (!tokens.has(login)) { const r = await call('POST', '/v1/sessions', null, { branch: CITY[login.split('-').at(-1)!], login, password: PASSWORD }); assert.equal(r.status, 201, login); tokens.set(login, r.body.token); } return tokens.get(login)!; };
const get = async (login: string, path: string) => call('GET', path, await as(login));
const version = async (id: string) => (await db.owner.query<{ v: number }>('SELECT facts_version::int AS v FROM offers WHERE id = $1', [id])).rows[0]!.v;
const cmd = async (login: string, id: string, c: { type: string; [k: string]: unknown }) => call('POST', `/v1/offers/${id}/commands`, await as(login), { ...c, ...(JUDGES.includes(c.type as Command['type']) && !('seen' in c) ? { seen: await version(id) } : {}) });
const row = async (id: string) => (await db.owner.query<{ status: string; receiver: string | null; state: any }>("SELECT status, state ->> 'receiverId' AS receiver, state FROM offers WHERE id = $1", [id])).rows[0]!;
const bread = async (from = 'donor-eg'): Promise<string> => {
  const c = await call('POST', '/v1/offers', await as(from), { clientKey: randomUUID(), message: 'عندي 30 رغيف فينو سادة، مخبوزين النهارده الساعة ستة الصبح ومتغلفين', photos: [] }); assert.equal(c.status, 201, JSON.stringify(c.body));
  const id = c.body.offer.id as string, r = await cmd(from, id, { type: 'confirmFacts', lines: c.body.offer.draftLines.map((l: object) => ({ ...l, allergens: ['gluten_wheat'], packaged: true, packagingDamaged: false, leftUnattended: false, servedBefore: false, homeMade: false, spoilage: [], needsChilling: false })) });
  assert.equal(r.body.offer?.status, 'IN_REVIEW', JSON.stringify(r.body)); return id;
};
const offered = async (from?: string) => { const id = await bread(from), r = await cmd('dispatcher-eg', id, { type: 'approve' }); assert.equal(r.body.offer?.status, 'OFFERED', JSON.stringify(r.body)); return id; };
const loginOf = (place: string) => [...ids].find(([, p]) => p === place)![0];
const NO = { type: 'charityRespond', answer: 'decline' };

test('the source comes from the person who writes, and the destination is filled in when the facts are confirmed', async () => {
  for (const [login, name] of [['donor-eg', 'فرن السنابل'], ['restaurant-eg', 'مطعم النوّة'], ['hotel-eg', 'فندق باب البحر'], ['caterer-eg', 'ولائم الفنار']] as const) {
    assert.equal((await get(login, '/v1/me')).body.place.donor, name);
    const c = await call('POST', '/v1/offers', await as(login), { clientKey: randomUUID(), message: '10 plain rolls, baked at 6am today, wrapped', photos: [] }); assert.equal(c.body.offer.donorId, ids.get(login)); assert.equal(c.body.offer.receiverId, null, 'nobody knows yet what the food is');
  }
  const o = (await row(await bread())).state; assert.equal(o.receiverId, ids.get('charity-eg'), 'the nearest'); assert.equal((await row(await bread('hotel-eg'))).receiver, ids.get('kitchen-eg'));
  assert.equal((await call('POST', '/v1/offers', await as('dispatcher-eg'), { clientKey: randomUUID(), message: '10 plain rolls', photos: [] })).body.error, 'no_place', 'a dispatcher has no place, and there are several');
  const gb = await call('POST', '/v1/offers', await as('dispatcher-gb'), { clientKey: randomUUID(), message: '10 plain rolls', photos: [] }); assert.equal(gb.status, 201); assert.ok(gb.body.offer.receiverId); assert.equal(gb.body.offer.place, undefined);
});
test('a dispatcher sees every place with what speaks against it, and picks another', async () => {
  const id = await bread(), r = await get('dispatcher-eg', `/v1/offers/${id}/destinations`); assert.equal(r.status, 200);
  assert.deepEqual(r.body.destinations.map((d: { id: string }) => loginOf(d.id)), ['charity-eg', 'fridge-eg', 'kitchen-eg', 'distributor-eg']); assert.equal(r.body.destinations[0].current, true); assert.ok(r.body.destinations.every((d: { misfits: string[] }) => d.misfits.length === 0));
  for (const l of ['donor-eg', 'volunteer-eg', 'charity-eg', 'admin-eg']) assert.ok([403, 404].includes((await get(l, `/v1/offers/${id}/destinations`)).status), l); assert.equal((await get('dispatcher-gb', `/v1/offers/${id}/destinations`)).status, 404);
  const before = await version(id), set = { type: 'setDestination', destinationId: ids.get('fridge-eg') };
  for (const l of ['donor-eg', 'volunteer-eg', 'admin-eg']) assert.equal((await cmd(l, id, set)).status, 403, l); for (const l of ['charity-eg', 'dispatcher-gb', 'dispatcher-eg2']) assert.equal((await cmd(l, id, set)).status, 404, l);
  assert.equal((await cmd('dispatcher-eg', id, { ...set, seen: before - 1 })).body.error, 'facts_changed'); assert.equal((await call('POST', `/v1/offers/${id}/commands`, await as('dispatcher-eg'), set)).status, 400, 'a judgement needs the version that was seen');
  for (const bad of [{ ...set, destinationId: 'x' }, { ...set, force: true }, { type: 'setDestination' }, { type: 'noAnswer' }]) assert.equal((await cmd('dispatcher-eg', id, bad)).status, 400, JSON.stringify(bad));
  for (const other of [ids.get('charity-gb'), ids.get('charity-eg2'), ids.get('hotel-eg'), randomUUID()]) assert.equal((await cmd('dispatcher-eg', id, { ...set, destinationId: other })).body.error, 'destination_not_found');
  const p = await cmd('dispatcher-eg', id, set); assert.equal(p.status, 200, JSON.stringify(p.body)); assert.equal(p.body.offer.place.receiver, 'ثلاجة شارع النخيل'); assert.equal(p.body.offer.place.several.type, 'public_fridge'); assert.equal(await version(id), before + 1); assert.equal(p.body.offer.approval, null);
  assert.equal((await cmd('dispatcher-eg', id, { type: 'approve' })).body.offer.status, 'OFFERED');
  const { rows } = await db.owner.query('SELECT r.destination_id AS judged, a.destination_id AS approved FROM approvals a JOIN rule_results r USING (offer_id, facts_version) WHERE a.offer_id = $1', [id]); assert.deepEqual(rows, [{ judged: ids.get('fridge-eg'), approved: ids.get('fridge-eg') }]);
  assert.ok((await get('dispatcher-eg', `/v1/offers/${id}/audit`)).body.entries.some((e: { action: string; delta: { destination?: string } }) => e.action === 'destination_set' && e.delta.destination === ids.get('fridge-eg')));
});
test('food goes only to a place that takes it: milk from the hotel to the kitchen, a meal past it', async () => {
  for (const [message, itemCode, to] of [['30 yoghurts from the fridge', 'dairy', 'kitchen-eg'], ['30 boxes of curry', 'cooked_meal', 'charity-eg']] as const) {
    const c = await call('POST', '/v1/offers', await as('hotel-eg'), { clientKey: randomUUID(), message, photos: [] }), id = c.body.offer.id;
    const r = await cmd('hotel-eg', id, { type: 'confirmFacts', lines: [{ ...c.body.offer.draftLines[0], itemCode, quantity: 30, unit: 'box', fillings: [], allergens: ['milk'], packaged: true, packagingDamaged: false, leftUnattended: false, servedBefore: false, homeMade: false, spoilage: [], needsChilling: true, bakedAt: '2026-12-23T10:00:00.000Z', keptAs: 'chilled', tempC: 4, tempAt: '2026-12-23T13:50:00.000Z', minutesOut: 0 }] });
    assert.equal(loginOf(r.body.offer.receiverId), to, itemCode); assert.equal(r.body.offer.status, 'ON_HOLD', 'the rules still ask for a review');
  }
});
test('a "no" goes to the next place after a dispatcher has approved again, and the one that said no sees nothing more', async () => {
  const id = await offered(), r = await cmd('charity-eg', id, NO); assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.offer.status, 'DECLINED', 'the apps of today read an offer here'); assert.equal(r.body.offer.receiverId, ids.get('charity-eg')); assert.doesNotMatch(JSON.stringify(r.body.offer), new RegExp(ids.get('fridge-eg')!));
  let now = await row(id); assert.deepEqual([now.status, now.receiver, now.state.approval], ['IN_REVIEW', ids.get('fridge-eg'), null]);
  for (const l of ['charity-eg', 'fridge-eg']) assert.equal((await get(l, `/v1/offers/${id}`)).status, 404, `${l} waits for the approval`);
  const seen = (await get('dispatcher-eg', `/v1/offers/${id}`)).body.offer; assert.deepEqual(seen.declined.map((x: { destinationId: string; reason: string }) => [loginOf(x.destinationId), x.reason]), [['charity-eg', 'no']]);
  await cmd('dispatcher-eg', id, { type: 'approve' }); assert.equal((await get('charity-eg', `/v1/offers/${id}`)).status, 404);
  const theirs = (await get('fridge-eg', `/v1/offers/${id}`)).body.offer; assert.equal(theirs.status, 'OFFERED'); assert.equal('declined' in theirs, false, 'who said no before is not theirs to know'); assert.ok(!theirs.events.some((e: { type: string }) => e.type === 'charity_declined'));
  const event = (await db.owner.query("SELECT actor ->> 'userId' AS by FROM offer_events WHERE offer_id = $1 AND type = 'charity_declined'", [id])).rows; assert.equal(event.length, 1); assert.equal(event[0].by, (await get('charity-eg', '/v1/me')).body.id, 'the history names the person who said it');
  for (const next of ['fridge-eg', 'kitchen-eg']) { await cmd(next, id, NO); await cmd('dispatcher-eg', id, { type: 'approve' }); }
  assert.equal((await row(id)).receiver, ids.get('distributor-eg')); assert.equal((await row(id)).state.answerBy, undefined); await cmd('distributor-eg', id, NO); now = await row(id); assert.equal(now.status, 'DECLINED'); assert.equal(now.state.declined.length, 4);
});
test('no answer in 20 minutes does the same once, also with two timers at the same moment', async () => {
  const id = await offered(), alone = (await (async () => { const c = await call('POST', '/v1/offers', await as('donor-gb'), { clientKey: randomUUID(), message: '30 plain loaves, baked at 6 this morning, wrapped', photos: [] }), x = c.body.offer.id as string; await cmd('donor-gb', x, { type: 'confirmFacts', lines: c.body.offer.draftLines.map((l: object) => ({ ...l, allergens: ['gluten_wheat'], packaged: true, packagingDamaged: false, leftUnattended: false, servedBefore: false, homeMade: false, spoilage: [], needsChilling: false })) }); await cmd('dispatcher-gb', x, { type: 'approve' }); return x; })());
  try {
    clock = NOW + 19 * 60_000; await app.sweep(); assert.equal((await row(id)).status, 'OFFERED');
    clock = NOW + 21 * 60_000; await Promise.all([app.sweep(), app.sweep()]); await app.sweep(); const o = await row(id); assert.deepEqual([o.status, o.receiver, o.state.declined.length], ['IN_REVIEW', ids.get('fridge-eg'), 1]);
    assert.equal((await db.owner.query("SELECT count(*)::int n FROM offer_events WHERE offer_id = $1 AND type = 'answer_overdue'", [id])).rows[0].n, 1); assert.equal((await cmd('charity-eg', id, { type: 'charityRespond', answer: 'accept_all' })).status, 404, 'too late');
    assert.equal((await row(alone)).status, 'OFFERED', 'with one destination it waits until the time of the food is over');
  } finally { clock = NOW; }
});
test('nobody of one place lists, opens or moves an offer of another, by the API or straight in Postgres', async () => {
  const id = await offered('hotel-eg'), its = loginOf((await row(id)).receiver!); assert.equal(its, 'kitchen-eg');
  const lists = async (l: string) => (await get(l, '/v1/offers')).body.offers.some((o: { id: string }) => o.id === id); assert.ok(await lists('hotel-eg')); assert.ok(await lists(its));
  for (const l of ['donor-eg', 'restaurant-eg', 'charity-eg', 'fridge-eg', 'donor-eg2', 'charity-eg2', 'donor-gb', 'charity-gb']) {
    assert.equal(await lists(l), false, l); assert.equal((await get(l, `/v1/offers/${id}`)).status, 404, l); assert.equal((await cmd(l, id, l.startsWith('charity') || l.startsWith('fridge') ? NO : { type: 'cancel' })).status, 404, l); assert.equal((await get(l, `/v1/offers/${id}/handover-code`)).status, 404, l);
    const p = (await db.owner.query('SELECT id, tenant_id, region_id, country_code, org_path::text FROM people WHERE login = $1', [l])).rows[0], s = { tenantId: p.tenant_id, regionId: p.region_id, countryCode: p.country_code, orgPath: p.org_path, userId: p.id };
    await withScope(db.app, s, async (c) => { assert.equal((await c.query('SELECT 1 FROM offers WHERE id = $1', [id])).rowCount, 0, l); assert.equal((await c.query('UPDATE offers SET due_at = NULL WHERE id = $1', [id])).rowCount, 0, l); });
  }
  assert.equal((await row(id)).status, 'OFFERED');
});
test('people served takes a number and no text, only from the place that signed', async () => {
  const id = await offered(), run = async (l: string, c: { type: string; [k: string]: unknown }) => { const r = await cmd(l, id, c); assert.equal(r.status, 200, JSON.stringify(r.body)); }, count = async (l: string, body: unknown) => call('POST', `/v1/offers/${id}/served`, await as(l), body);
  assert.equal((await count('charity-eg', { people: 5 })).body.error, 'wrong_status'); await run('charity-eg', { type: 'charityRespond', answer: 'accept_all' }); await run('volunteer-eg', { type: 'claim' });
  await run('volunteer-eg', { type: 'handover', code: (await get('donor-eg', `/v1/offers/${id}/handover-code`)).body.code, counts: { l1: 30 }, spoilage: [], packagingDamaged: false }); await run('charity-eg', { type: 'receive', result: 'received' });
  assert.equal('served' in (await get('charity-eg', `/v1/offers/${id}`)).body.offer, false);
  for (const bad of [{ people: 'the Hassan family' }, { people: 1.5 }, { people: -1 }, { people: 10_001 }, { people: 3, name: 'x' }, {}, null]) assert.equal((await count('charity-eg', bad)).status, 400, JSON.stringify(bad));
  assert.equal((await count('charity-eg', { people: 60 })).status, 201); assert.equal((await count('charity-eg', { people: 62 })).body.offer.served, 62); assert.equal((await get('dispatcher-eg', `/v1/offers/${id}`)).body.offer.served, 62);
  for (const [l, want] of [['dispatcher-eg', 403], ['donor-eg', 403], ['fridge-eg', 404], ['charity-gb', 404]] as const) assert.equal((await count(l, { people: 9 })).status, want, l);
});
test('an admin adds, changes and closes places inside their own area, and nobody else does', async () => {
  const boss = await as('admin-eg'), branch = 'eg.alexandria.smouha', shape = { kind: 'receiver', type: 'public_fridge', name: 'Invented Fridge', branch, lat: 31.21, lng: 29.95, accepts: ['dry_bakery'], opens: '08:00', closes: '22:00', nonprofit: null };
  const made = await call('POST', '/v1/admin/places', boss, shape); assert.equal(made.status, 201, JSON.stringify(made.body)); const { kind: _, branch: __, ...rest } = shape, list = async (t: string) => (await call('GET', '/v1/admin/places', t)).body.places as { id: string; name: string; branch: string; closed: boolean; accepts: string[] }[];
  assert.ok((await list(boss)).some((p) => p.id === made.body.id && p.accepts[0] === 'dry_bakery')); assert.ok((await list(await as('admin-eg2'))).every((p) => p.branch === branch)); assert.ok(!(await list(await as('admin-gb'))).some((p) => p.id === made.body.id));
  for (const bad of [{ ...shape, type: 'bakery' }, { ...shape, kind: 'donor' }, { ...shape, accepts: ['gold'] }, { ...shape, closes: null }, { ...shape, opens: '23:00' }, { ...shape, name: ' ' }, { ...shape, note: 'x' }, { ...shape, kind: 'donor', type: 'hotel' }]) assert.equal((await call('POST', '/v1/admin/places', boss, bad)).status, 400, JSON.stringify(bad));
  for (const where of ['gb.london.hackney', 'eg.alexandria.nowhere']) assert.equal((await call('POST', '/v1/admin/places', boss, { ...shape, branch: where })).body.error, 'outside_your_area');
  const change = (t: string, body: object) => call('PATCH', `/v1/admin/places/${made.body.id}`, t, body); assert.equal((await change(boss, { ...rest, type: 'hotel', accepts: [], opens: null, closes: null, closed: false })).status, 400, 'a destination does not turn into a source');
  assert.equal((await change(await as('admin-gb'), { ...rest, closed: true })).status, 404); for (const l of ['donor-eg', 'dispatcher-eg', 'volunteer-eg', 'charity-eg']) { assert.equal((await change(await as(l), { ...rest, closed: true })).status, 403); assert.equal((await get(l, '/v1/admin/places')).status, 403); assert.equal((await call('POST', '/v1/admin/places', await as(l), shape)).status, 403); }
  const side = { name: 'x', lat: 1, lng: 1 }; assert.equal((await call('PATCH', `/v1/admin/branches/${branch}`, boss, { donor: side, receiver: { ...side, closes: '20:00', nonprofit: null } })).body.error, 'several_places'); assert.ok(!(await list(boss)).some((p) => p.name === 'x'), 'and nothing was renamed');
  assert.equal((await change(boss, { ...rest, closed: true })).status, 200); assert.equal((await list(boss)).find((p) => p.id === made.body.id)!.closed, true);
  const { entries } = (await call('GET', '/v1/admin/log', boss)).body; assert.deepEqual(entries.slice(0, 2).map((e: { action: string }) => e.action), ['party_changed', 'party_added']); assert.doesNotMatch(JSON.stringify(entries), /Invented/);
});
test('a person of an area with several places is given one, and until then finds nothing and is told', async () => {
  const boss = await as('admin-eg'), branch = 'eg.alexandria.sidi_gaber', add = (login: string, more: object = {}) => call('POST', '/v1/admin/people', boss, { name: 'Invented Person', login, role: 'donor', branch, ...more });
  assert.equal((await add('wrong-side', { place: ids.get('charity-eg') })).body.error, 'place_wrong'); assert.equal((await add('wrong-area', { place: ids.get('donor-eg2') })).body.error, 'place_wrong'); assert.equal((await add('bad', { place: 'x' })).status, 400);
  const made = await add('new-cook'), inn = async (password: string) => (await call('POST', '/v1/sessions', null, { branch: 'alexandria', login: 'new-cook', password })).body.token as string, first = await inn(made.body.password);
  await call('POST', '/v1/me/password', first, { old: made.body.password, fresh: 'a longer password' }); const t = await inn('a longer password'), me = await call('GET', '/v1/me', t); assert.equal(me.status, 200); assert.equal(me.body.noPlace, true); assert.equal((await get('donor-eg', '/v1/me')).body.noPlace, undefined);
  assert.deepEqual((await call('GET', '/v1/offers', t)).body.offers, []); assert.equal((await call('POST', '/v1/offers', t, { clientKey: randomUUID(), message: '10 plain rolls', photos: [] })).body.error, 'no_place');
  assert.equal((await call('PATCH', `/v1/admin/people/${made.body.id}`, boss, { place: ids.get('hotel-eg') })).status, 200); assert.equal((await call('GET', '/v1/me', t)).status, 401, 'the session of the old place has ended');
  assert.equal((await call('GET', '/v1/me', await inn('a longer password'))).body.place.donor, 'فندق باب البحر'); assert.equal((await call('GET', '/v1/admin/people', boss)).body.people.find((p: { id: string }) => p.id === made.body.id).place, ids.get('hotel-eg'));
});
test('an area with one source and one destination answers as before', async () => {
  const me = (await get('donor-gb', '/v1/me')).body; assert.deepEqual(Object.keys(me.place).sort(), ['closes', 'donor', 'dropoffAt', 'meters', 'pickupAt', 'receiver', 'timeZone']); assert.equal('noPlace' in me, false);
  const c = await call('POST', '/v1/offers', await as('donor-gb'), { clientKey: randomUUID(), message: '30 plain loaves, baked at 6 this morning, wrapped', photos: [] }); assert.equal(c.body.offer.receiverId, ids.get('charity-gb'));
});
test('the audit chain is whole after all of this', async () => { for (const p of ['EG', 'GB'] as const) assert.deepEqual((await withScope(db.audit, { ...demo[p], orgPath: 'x', userId: demo[p].tenantId }, (q) => q.query('SELECT * FROM audit_check()'))).rows, []); });
