import test from 'node:test';
import assert from 'node:assert/strict';
import { Gateway, mask, MemoryCache, MemoryQuotaStore, MockProvider, type Provider, type ProviderRequest } from '../src/index.ts';

// Every number and address here is made up. The UK and US ones are from the ranges kept for films and examples.
const arabic = (s: string) => s.replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]!), persian = (s: string) => s.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]!);
const PHONES = [
  '01005550123', '010 0555 0123', '010-0555-0123', '0100 555 0123', '(010) 0555 0123', '010.0555.0123', '01 00 55 50 12 3', '+201005550123', '+20 100 555 0123', '+20 (0)10 0555 0123', '(+20) 10 0555 0123', '+ 20 100 555 0123', '00201005550123', '0020 100 555 0123', '201005550123', '1005550123', '02 25550123', '03 5550123', '+20 2 25550123',
  '07700 900123', '07700900123', '+44 7700 900123', '+44 (0)20 7946 0123', '020 7946 0123', '0161 496 0123', '0044 7700 900123',
  '030 23125 123', '030/23125123', '0151 2345 6789', '0151 234 567 89', '+49 151 23456789', '+49 (0)30 23125 123', '0171-2345678',
  '(512) 555-0123', '512-555-0123', '512.555.0123', '5125550123', '1-512-555-0123', '+1 512 555 0123', '555-0123', '06 12 34 56 78',
];
for (const p of PHONES) test(`hidden: ${p}`, () => {
  for (const n of [p, arabic(p), persian(p), p.replaceAll(' ', '\u00a0'), `\u200e${p.replaceAll(' ', ' \u200e')}\u200e`]) for (const [before, after] of [['12 boxes, call ', ' before 7:30'], ['كلمني ', ' بعد العصر'], ['', ''], ['ت', '.']] as const) {
    const out = mask(before + n + after);
    assert.doesNotMatch(out.replace('12 boxes', '').replace('7:30', ''), /[\d٠-٩۰-۹]/, out);
    assert.ok(out.includes('[phone]') && out.startsWith(before.slice(0, 1)) && out.includes(after), out);
  }
});
test('e-mail addresses and links are hidden, and the words beside them stay', () => {
  for (const [from, to] of [
    ['write to nour.demo+food@example.com, 12 boxes', 'write to [email], 12 boxes'], ['nour@bakery.example.co.uk.', '[email].'], ['nour @ example.com', '[email]'], ['ابعت على nour@example.com، 12 علبة', 'ابعت على [email]، 12 علبة'],
    ['see https://example.com/a?tel=01005550123 for 12 rolls', 'see [link] for 12 rolls'], ['www.example.de/karte.', '[link].'], ['wa.me/201005550123', '[link]'], ['our page example.com has it', 'our page [link] has it'], ['(https://t.me/invented)', '([link])'],
  ] as const) assert.equal(mask(from), to);
});
test('a long number is hidden, also when nobody says what it is', () => {
  assert.equal(mask('batch 12345678'), 'batch [number]'); assert.equal(mask('card 4000123412341234'), 'card [number]'); assert.equal(mask('L1234567'), 'L[number]');
});
const STAYS = [
  '12 boxes at 7:30, 4°C, use by 28/12/2026', '40 rolls, 30 loaves, 120 biscuits', '1200 rolls', '1200-1500 rolls', '30-40 rolls', 'between 100 and 150', '10 20 30 40 50', '24 boxes of 12', '1.5 kg, 2,500 g, 12.75 kg', '1,200,000',
  '28-12-2026', '28.12.2026', '28 12 2026', '12/28/2026', '2026-12-28', '2026-12-28T07:30:00.000Z 40 rolls', '28/12/26', '28/12 - 30/12 120 boxes', '28/12/2026 120 boxes 30 trays', '28-12-2026 120 boxes', '28/12/2026 07:30',
  '7:30-9:30', '07:30 - 09:30', '07.30-09.30', '07.30 - 09.30 120 rolls', '7.30 12 boxes', '0730-0930', '07:30:15', '21:00', '-18°C', '+4 °C', 'from -18 to +4', '63 C at 14:05', '3/4 full, open 24/7', '5 boxes @ 7.30pm', '10 loaves/2 trays', 'Baked at 6. 12 boxes left.', 'e.g. bread. Me and Ali.', '12\n30\n45\n60\n120\n150',
];
for (const s of STAYS) test(`stays: ${JSON.stringify(s)}`, () => { for (const x of [s, arabic(s), persian(s)]) assert.equal(mask(x), x); });
test('a count beside a phone number stays', () => {
  for (const [from, to] of [
    ['01005550123 12 علبة', '[phone] 12 علبة'], ['12 01005550123', '12 [phone]'], ['07700 900123 12 boxes', '[phone] 12 boxes'], ['40 512 555 0123 12', '40 [phone] 12'], ['+20 100 555 0123 12 boxes', '[phone] 12 boxes'], ['7:30 01005550123', '7:30 [phone]'], ['28/12/2026 01005550123', '28/12/2026 [phone]'], ['01005550123 / 01005550124', '[phone] / [phone]'],
  ] as const) { assert.equal(mask(from), to); assert.equal(mask(arabic(from)), arabic(to)); }
});
test('hiding twice changes nothing more, and a long message takes no time', () => {
  const once = mask('call 01005550123 or nour@example.com'); assert.equal(mask(once), once);
  for (const s of ['a'.repeat(4000), '1 '.repeat(2000), 'a.'.repeat(2000), 'a-'.repeat(2000), 'a@'.repeat(2000), '1/'.repeat(2000), ' '.repeat(4000), '1' + ' '.repeat(3998) + '@']) { const t = performance.now(); mask(s); assert.ok(performance.now() - t < 1500, s.slice(0, 4)); }
});

const scope = { tenantId: 't1', regionId: 'r1', countryCode: 'EG' };
const SECRET = /5550123|٥٥٥٠١٢٣|nour|example/;
const watching = (answer?: string) => { const seen: Omit<ProviderRequest, 'signal'>[] = [], mock = new MockProvider(); const p: Provider = { id: 'fake', model: 'x', mode: 'live', price: mock.price, complete: async (r) => { const { signal: _, ...rest } = r; seen.push(structuredClone(rest)); return answer === undefined ? mock.complete(r) : { text: answer, inputTokens: 1, outputTokens: 1, estimated: false }; } }; return { p, seen }; };
const gw = (p: Provider, cache: MemoryCache | null = null) => new Gateway({ providers: [p], cache, quota: new MemoryQuotaStore({ maxCallsPerDay: 100, maxMicroUsdPerDay: 100_000_000 }) });
const MESSAGE = 'عندي 40 رغيف فينو سادة، طالعين النهارده الساعة 6 الصبح. كلمني ٠١٠ ٠٥٥٥ ٠١٢٣ أو nour@example.com';
const photos = [{ photoId: '01005550123', kind: 'note' as const, text: 'Use by 28/12/2026. Tel 010-0555-0123', readable: true, count: 12, suspectedSpoilage: [] }];

test('a reader, the cache and the trace never get a contact detail, and the facts are still read', async () => {
  const { p, seen } = watching(), kept: string[] = [];
  class Watched extends MemoryCache { override set(k: string, v: Parameters<MemoryCache['set']>[1]) { kept.push(JSON.stringify(v)); super.set(k, v); } }
  const input = { message: MESSAGE, photos, locale: 'ar-EG' }, g = gw(p, new Watched()), r = await g.extract(input, scope);
  assert.ok(r.ok); assert.equal(seen.length, 1);
  for (const x of [...seen, kept, r]) assert.doesNotMatch(JSON.stringify(x), SECRET);
  assert.match(seen[0]!.user, /\[phone\]/); assert.match(seen[0]!.user, /28\/12\/2026/);
  assert.equal(r.extraction.lines[0]!.quantity.value, 40); assert.equal(r.extraction.lines[0]!.bakeHour.value, 6); assert.equal(r.unsupported.length, 0); assert.equal(r.extraction.language, 'ar');
  assert.equal(input.message, MESSAGE); assert.equal(input.photos[0]!.photoId, '01005550123', 'what the caller holds is not changed');
});
test('an answer that brings a phone number back as a quote is not believed', async () => {
  const good = await gw(new MockProvider()).extract({ message: MESSAGE, photos: [], locale: 'ar-EG' }, scope); assert.ok(good.ok);
  const e = structuredClone(good.extraction); e.lines[0]!.quantity = { ...e.lines[0]!.quantity, value: 555, evidence: '٠١٠ ٠٥٥٥ ٠١٢٣' };
  const r = await gw(watching(JSON.stringify(e)).p).extract({ message: MESSAGE, photos: [], locale: 'ar-EG' }, scope);
  assert.ok(r.ok); assert.deepEqual(r.unsupported, [{ line: 0, field: 'quantity' }]); assert.doesNotMatch(JSON.stringify(r), SECRET);
});
