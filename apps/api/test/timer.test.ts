import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { LONGEST, Timer } from '../src/timer.ts';

const T0 = Date.parse('2026-12-23T12:00:00Z'), MIN = 60_000;
/** Lets every promise that waits go on. The timers themselves stand still. */
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
/** Things that are due at some time, as the offers in the database are. */
async function world(t: { after(fn: () => unknown): void }, due: number[]) {
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: T0 });
  const w = { due, rounds: 0, moved: [] as number[], during: null as (() => void | Promise<void>) | null, broken: false }, logs: string[] = [];
  const timer = new Timer({ now: Date.now, log: (m) => logs.push(m), next: async () => (w.due.length ? Math.min(...w.due) : null),
    round: async () => { w.rounds++; if (w.broken) throw new Error('no database'); const over = w.due.filter((x) => x <= Date.now()); w.due = w.due.filter((x) => x > Date.now()); w.moved.push(...over.map(() => Date.now() - T0)); await w.during?.(); return over.length; } });
  t.after(async () => { await timer.stop(); mock.timers.reset(); });
  const pass = async (ms: number) => { for (let left = ms; left > 0; left -= MIN) { mock.timers.tick(Math.min(left, MIN)); await settle(); } };
  await timer.start(); return { w, timer, pass, logs };
}

test('nothing due: no question to the database for an hour, and a look after six', async (t) => {
  const { w, pass } = await world(t, []); assert.equal(w.rounds, 1);
  await pass(60 * MIN); assert.equal(w.rounds, 1); await pass(LONGEST - 60 * MIN); assert.equal(w.rounds, 2);
});
test('whatever fell due while nobody was here is moved at the start, and the next one at its minute', async (t) => {
  const { w, pass } = await world(t, [T0 - 3 * MIN, T0 - 2 * MIN, T0 - MIN, T0 + 20 * MIN]); assert.equal(w.moved.length, 3);
  await pass(19 * MIN); assert.equal(w.moved.length, 3); await pass(MIN); assert.deepEqual(w.moved.slice(3), [20 * MIN]);
});
test('a save that makes something due earlier wakes it earlier, and a later one changes nothing', async (t) => {
  const { w, timer, pass } = await world(t, [T0 + 90 * MIN]);
  w.due.push(T0 + 20 * MIN); timer.hear(T0 + 20 * MIN); w.due.push(T0 + 60 * MIN); timer.hear(T0 + 60 * MIN);
  await pass(20 * MIN); assert.deepEqual(w.moved, [20 * MIN]); await pass(70 * MIN); assert.deepEqual(w.moved, [20 * MIN, 60 * MIN, 90 * MIN]);
});
test('a save in the middle of a round is not lost, although the round had already looked', async (t) => {
  const { w, timer, pass } = await world(t, [T0 + 5 * MIN, T0 + 90 * MIN]);
  // The question for the next one is answered before this save, and the timer hears of it before the round has ended.
  w.during = async () => { w.during = null; queueMicrotask(() => { timer.hear(T0 + 10 * MIN); queueMicrotask(() => queueMicrotask(() => w.due.push(T0 + 10 * MIN))); }); };
  await pass(10 * MIN); assert.deepEqual(w.moved, [5 * MIN, 10 * MIN]);
});
test('a database that is away is asked less and less often, and something that will not move is not tried at once', async (t) => {
  const { w, pass, logs } = await world(t, []); w.broken = true; await pass(LONGEST); const before = w.rounds; assert.equal(logs.at(-1), 'timer failed');
  await pass(60 * MIN); assert.ok(w.rounds - before >= 5 && w.rounds - before <= 8, String(w.rounds - before)); w.broken = false; await pass(15 * MIN); const now = w.rounds; await pass(60 * MIN); assert.equal(w.rounds, now);
});
test('after a stop nothing runs', async (t) => { const { w, timer, pass } = await world(t, [T0 + MIN]); await timer.stop(); timer.hear(T0 + 2 * MIN); await pass(10 * MIN); assert.equal(w.rounds, 1); });
