import test from 'node:test';
import assert from 'node:assert/strict';
import { CARD_IDS, cardsToRepeat, MAX_CODE_ATTEMPTS, TRAINING, type Both } from '../src/index.ts';

const said = (lang: 'en' | 'ar') => TRAINING.cards.flatMap((c) => [c.title, c.text, c.question, ...c.options]).map((b: Both) => b[lang]);
test('five cards, each with a question, in both languages', () => {
  assert.deepEqual(TRAINING.cards.map((c) => c.id), [...CARD_IDS]); assert.equal(CARD_IDS.length, 5);
  for (const c of TRAINING.cards) assert.equal(c.options.length, 3); for (const t of [...said('en'), TRAINING.notice.en]) assert.match(t, /^[A-Z]/); for (const t of [...said('ar'), TRAINING.notice.ar]) assert.match(t, /[\u0600-\u06ff]/);
});
test('the cards name no limit, say that they are demo training, and give no answer away', () => {
  for (const t of [...said('en'), ...said('ar')]) assert.doesNotMatch(t, /\d|°|degrees|minutes|hours|دقيقة|ساعات|درجات/, t);
  assert.match(TRAINING.notice.en, /demo training. No food-safety expert has approved it/); assert.match(TRAINING.notice.ar, /تجريبي/); assert.doesNotMatch(JSON.stringify(TRAINING), /"(right|correct|answer)"/i); assert.equal(MAX_CODE_ATTEMPTS, 5, 'the first card says five');
});
test('only five right answers pass, and a wrong or missing one names its card', () => {
  const right = { code: 1, warmth: 0, road: 2, spoiled: 1, wrong: 0 }; assert.deepEqual(cardsToRepeat(right), []); assert.deepEqual(cardsToRepeat({}), [...CARD_IDS]);
  for (const id of CARD_IDS) { assert.deepEqual(cardsToRepeat({ ...right, [id]: (right[id] + 1) % 3 }), [id]); const { [id]: _, ...rest } = right; assert.deepEqual(cardsToRepeat(rest), [id]); }
});
