// Run with: node --test src/lib/aroundTheClock.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { createAroundTheClock, applyThrow, computeStats, undo } from './aroundTheClock.js';

const T0 = 1_000_000;
const play = (times, state = createAroundTheClock()) =>
  times.reduce((s, seconds) => applyThrow(s, true, T0 + seconds * 1000).state, state);
const secondsAt = (state, seconds) => computeStats(state, T0 + seconds * 1000).seconds;

test('the clock runs from the first dart', () => {
  assert.equal(secondsAt(play([0, 10, 20]), 20), 20);
  assert.equal(secondsAt(play([0, 10, 20]), 25), 25);
  assert.equal(secondsAt(createAroundTheClock(), 25), 0);
});

test('a day away counts as one minute', () => {
  assert.equal(secondsAt(play([0, 86400]), 86400), 60);
});

test('the clock stops a minute after the last dart', () => {
  const state = play([0, 10]);
  assert.equal(secondsAt(state, 10 + 61), 70);
  assert.equal(secondsAt(state, 10 + 3600), 70);
});

test('finishing by hand adds nothing after the last dart', () => {
  const state = { ...play([0, 10]), finishedAt: T0 + 40_000 };
  assert.equal(secondsAt(state, 9999), 10);
});

test('a full round reports its time', () => {
  const state = play(Array.from({ length: 21 }, (_, i) => i * 5));
  assert.ok(state.finishedAt);
  assert.equal(secondsAt(state, 9999), 100);
});

test('undo takes the clock back too', () => {
  assert.equal(secondsAt(undo(play([0, 10, 20])), 10), 10);
});

test('a game saved by the previous version never gets a time that is too fast', () => {
  const now = play([0, 10]);
  const { lastDartAt, elapsedMs, ...old } = now;
  assert.ok(lastDartAt && elapsedMs);
  assert.equal(secondsAt(old, 200), 200);
  const next = applyThrow(old, true, T0 + 300_000).state;
  assert.equal(secondsAt(next, 300), 300);
  assert.equal(secondsAt(applyThrow(next, true, T0 + 305_000).state, 305), 305);
  assert.equal(secondsAt({ ...old, finishedAt: T0 + 400_000 }, 9999), 400);
});
