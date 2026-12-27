// Run with: node --test src/lib/oneTwentyOne.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { createOneTwentyOne, applyVisitTotal, clampTarget, nextTarget, computeStats } from './oneTwentyOne.js';
import { isFinishable } from './x01Engine.js';

const missRound = (state) => {
  for (let i = 0; i < 3; i++) ({ state } = applyVisitTotal(state, 0));
  return state;
};

test('the target moves by one, past scores that cannot be finished', () => {
  const cases = [[121, true, 122], [122, false, 121], [161, true, 164], [164, false, 161], [170, true, 170]];
  for (const [target, made, next] of cases) assert.equal(nextTarget(target, made), next, `${target} ${made}`);
  for (let n = 121; n <= 170; n++) {
    assert.ok(isFinishable(nextTarget(n, true)), `up from ${n}`);
    assert.ok(isFinishable(nextTarget(n, false)), `down from ${n}`);
  }
});

test('the target is never below 121', () => {
  assert.equal(missRound(createOneTwentyOne()).target, 121);
  assert.equal(clampTarget(61), 121);
  assert.equal(createOneTwentyOne({ startTarget: 61 }).target, 121);
});

test('a miss above the start goes back one, also below the start', () => {
  assert.equal(missRound(createOneTwentyOne({ startTarget: 130 })).target, 129);
});

test('with "stay" a miss keeps the target', () => {
  assert.equal(missRound(createOneTwentyOne({ startTarget: 130, onFail: 'stay' })).target, 130);
});

test('a finish moves the target up and keeps the darts it took', () => {
  const start = createOneTwentyOne({ scoringMode: 'turnTotal' });
  const { state, outcome } = applyVisitTotal(start, 121, { dartsUsed: 3, finishedOnDouble: true });
  assert.equal(outcome, 'success');
  assert.equal(state.target, 122);
  assert.equal(computeStats(state).avgDartsPerSuccess, 3);
});

test('a session saved below 121 by an older version returns to 121', () => {
  const old = createOneTwentyOne();
  // It had no onFail setting and could be on 116.
  const saved = { ...old, settings: { startTarget: 121, roundsTarget: 10, scoringMode: 'dart' }, target: 116 };
  assert.equal(missRound(saved).target, 121);
});
