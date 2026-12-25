// Run with: node --test src/lib/checkoutTrainer.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { createCheckoutTrainer, applyAttempt, minDartsToFinish, undo, computeStats } from './checkoutTrainer.js';

const at = (target, settings) => {
  const state = createCheckoutTrainer({ attemptsTarget: 10, ...settings });
  return { ...state, current: { ...state.current, target } };
};

test('fewest darts a finish can take', () => {
  const expected = { 40: 1, 50: 1, 3: 2, 87: 2, 110: 2, 99: 3, 170: 3, 159: null, 1: null, 171: null };
  for (const [n, darts] of Object.entries(expected)) assert.equal(minDartsToFinish(Number(n)), darts, n);
});

test('a hit keeps the darts it took', () => {
  const { state, outcome } = applyAttempt(at(87), 'hit', 2);
  assert.equal(outcome, 'hit');
  assert.deepEqual(state.attempts, [{ target: 87, hit: true, bust: false, dartsUsed: 2 }]);
  assert.notEqual(state.current.target, 87);
});

test('an impossible hit is refused', () => {
  const before = at(87);
  assert.deepEqual(applyAttempt(before, 'hit', 1), { state: before, outcome: null });
  assert.equal(applyAttempt(before, 'hit', 4).outcome, null);
  assert.equal(applyAttempt(before, 'nope').outcome, null);
});

test('a miss and a bust are three darts', () => {
  let { state } = applyAttempt(at(40), 'miss');
  ({ state } = applyAttempt(state, 'bust', 1));
  assert.deepEqual(state.attempts.map((a) => [a.hit, a.bust, a.dartsUsed]), [[false, false, 3], [false, true, 3]]);
  assert.equal(computeStats(state).totalDarts, 6);
});

test('the last attempt ends the session', () => {
  let state = at(40);
  for (let i = 0; i < 10; i++) ({ state } = applyAttempt(state, 'miss'));
  assert.ok(state.finishedAt);
  assert.equal(applyAttempt(state, 'miss').outcome, null);
});

test('undo brings the target back', () => {
  const { state } = applyAttempt(at(87), 'hit', 3);
  assert.equal(undo(state).current.target, 87);
  assert.equal(undo(state).attempts.length, 0);
});

test('a session saved by the previous version continues', () => {
  const old = { ...at(40), current: { target: 40, darts: [] }, attempts: [{ target: 32, darts: [{ value: 32 }], hit: true, bust: false, dartsUsed: 1 }] };
  const { state } = applyAttempt(old, 'hit', 1);
  assert.deepEqual([computeStats(state).hits, computeStats(state).totalDarts], [2, 2]);
});
