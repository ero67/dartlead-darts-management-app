// Run with: node --test src/lib/x01Engine.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSoloX01, applyDart, applyVisitTotal, dartFromInput, computeStats } from './x01Engine.js';

const MISS = dartFromInput(0);

test('checkout % counts darts at a double, as matches do', () => {
  let state = createSoloX01({ startingScore: 40, legsTarget: 1 });
  for (const dart of [dartFromInput(20), MISS, MISS, dartFromInput(10, 'double')]) state = applyDart(state, dart).state;
  const stats = computeStats(state);
  assert.equal(stats.checkoutAttempts, 4);
  assert.equal(stats.checkoutsHit, 1);
  assert.equal(stats.checkoutPercent, 25);
  assert.equal(stats.checkoutCounting, 'darts');
});

test('a visit that never reaches a double is no attempt', () => {
  let state = createSoloX01({ startingScore: 120, legsTarget: 1 });
  for (let i = 0; i < 3; i++) state = applyDart(state, MISS).state;
  assert.equal(computeStats(state).checkoutAttempts, 0);
  assert.equal(computeStats(state).checkoutPercent, null);
});

test('3-dart totals count one attempt per visit from a finishable score', () => {
  let state = createSoloX01({ startingScore: 170, legsTarget: 1, scoringMode: 'turnTotal' });
  state = applyVisitTotal(state, 100).state;
  state = applyVisitTotal(state, 70, { dartsUsed: 2, finishedOnDouble: true }).state;
  assert.equal(computeStats(state).checkoutAttempts, 2);
  assert.equal(computeStats(state).checkoutPercent, 50);
});
