// Run with: node --test src/lib/oneTwentyOne.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { createOneTwentyOne, applyVisitTotal, nextTarget, computeStats } from './oneTwentyOne.js';
import { isFinishable } from './x01Engine.js';

const missRound = (state) => {
  for (let i = 0; i < 3; i++) ({ state } = applyVisitTotal(state, 0));
  return state;
};

test('the target moves by five, past scores that cannot be finished', () => {
  const cases = [[121, true, 126], [121, false, 116], [160, true, 167], [164, false, 158], [43, false, 41], [170, true, 170]];
  for (const [target, made, next] of cases) assert.equal(nextTarget(target, made), next, `${target} ${made}`);
  for (let n = 41; n <= 170; n++) {
    assert.ok(isFinishable(nextTarget(n, true)), `up from ${n}`);
    assert.ok(isFinishable(nextTarget(n, false)), `down from ${n}`);
  }
});

test('a miss can go below the start', () => {
  assert.equal(missRound(createOneTwentyOne({ startTarget: 121 })).target, 116);
});

test('a finish moves the target up and keeps the darts it took', () => {
  const { state, outcome } = applyVisitTotal(createOneTwentyOne({ startTarget: 61, scoringMode: 'turnTotal' }), 61, { dartsUsed: 2, finishedOnDouble: true });
  assert.equal(outcome, 'success');
  assert.equal(state.target, 66);
  assert.equal(computeStats(state).avgDartsPerSuccess, 2);
});

test('a session saved with the old rule continues with the new one', () => {
  const old = createOneTwentyOne({ startTarget: 121 });
  assert.equal(missRound({ ...old, settings: { ...old.settings, onFail: 'stay' } }).target, 116);
});
