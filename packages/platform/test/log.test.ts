import test from 'node:test';
import assert from 'node:assert/strict';
import { jsonLog, scrub, traceId } from '../src/index.ts';

const ID = '0c7b8f2e-5a35-4b43-9c57-3d3e6e1f2a10';
test('a log line is one line of JSON with the time, the level and the trace id', () => {
  const out: string[] = []; jsonLog((l) => out.push(l), () => 0)('request', { trace_id: 'a'.repeat(32), status: 200, ms: 3 });
  assert.equal(out.length, 1); assert.doesNotMatch(out[0]!, /\n/);
  assert.deepEqual(JSON.parse(out[0]!), { time: '1970-01-01T00:00:00.000Z', level: 'info', msg: 'request', trace_id: 'a'.repeat(32), status: 200, ms: 3 });
});
test('what people wrote and who they are never reach the log', () => {
  const s = JSON.stringify(scrub({
    message: 'forty loaves', offer: { note: 'ring the bell', donor: { displayName: 'Mona', phone_e164: '+201001234567' } }, password: 'x', code: '4821', Authorization: 'Bearer abc',
    why: 'call 0100 123 4567 or ٠١٠٠١٢٣٤٥٦٧ or mona@example.com', url: 'postgres://owner:hunter2@db:5432/frd', key: `sk-ant-${'a'.repeat(20)}`, session: `${'a'.repeat(40)}.${'b'.repeat(43)}`,
  }));
  for (const bad of ['forty', 'bell', 'Mona', '2010', '4821', 'Bearer', '0100', '٠١٠٠', 'mona', 'hunter2', 'sk-ant', 'aaaa', 'bbbb']) assert.ok(!s.includes(bad), `${bad} in ${s}`);
});
test('ids, times and counts stay readable', () => {
  const v = { offer_id: ID, at: '2026-12-23T14:00:00.000Z', line: `offer ${ID} at 2026-12-23T14:00:00Z`, ms: 12, status: 409, error_code: 'same_person' };
  assert.deepEqual(scrub(v), v);
});
test('a database error loses its text, which can quote a row', () => {
  const e = Object.assign(new Error('Key (login)=(mona) already exists'), { code: '23505', constraint: 'people_tenant_id_login_key' });
  const out: string[] = []; jsonLog((l) => out.push(l))('failed', { error: e });
  assert.doesNotMatch(out[0]!, /mona/); const l = JSON.parse(out[0]!); assert.equal(l.level, 'error'); assert.equal(l.error.sqlstate, '23505'); assert.ok(l.error.at.length > 0);
});
test('a well formed trace id is kept, and anything else is replaced', () => {
  const t = 'ab'.repeat(16), fresh = () => 'new';
  assert.equal(traceId(`00-${t}-${'1'.repeat(16)}-01`, fresh), t);
  for (const bad of [undefined, '', 'x', `00-${'0'.repeat(32)}-${'1'.repeat(16)}-01`, `00-${t}-1-01`, ['a']]) assert.equal(traceId(bad, fresh), 'new');
});
