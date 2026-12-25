// Run with: node --test src/lib/practiceSummary.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { computePracticeSummary, sessionSetup } from './practiceSummary.js';
import { createCheckoutTrainer, computeStats as checkoutStats } from './checkoutTrainer.js';

let clock = 1000;
const x01 = (startingScore, stats) => ({
  id: String(++clock), game: 'x01', finishedAt: clock, settings: { startingScore },
  stats: { legs: 1, totalDarts: 30, average: 50, firstNineAverage: 50, oneEighties: 0, highestCheckout: 0, bestLegDarts: 30, ...stats }
});
const checkout = (settings, stats) => ({
  id: String(++clock), game: 'checkout', finishedAt: clock, settings, stats: { attempts: 20, hits: 5, hitPercent: 25, bestStreak: 2, ...stats }
});
const DOUBLES = { min: 2, max: 50, oneDartOnly: true };
const LOW = { min: 2, max: 60, oneDartOnly: false };
const atc = (settings, stats) => ({
  id: String(++clock), game: 'aroundTheClock', finishedAt: clock, settings,
  stats: { targetsCompleted: 20, targetsTotal: 20, totalDarts: 60, seconds: 300, ...stats }
});

test('a 121 session cannot beat 501', () => {
  const s = computePracticeSummary([
    x01(501, { average: 55, firstNineAverage: 60, bestLegDarts: 24 }),
    x01(121, { average: 90, firstNineAverage: 90, bestLegDarts: 4, highestCheckout: 121 }),
    x01(121, { average: 95, bestLegDarts: 3 })
  ]).x01;
  assert.deepEqual([s.setup.startingScore, s.bestAverage, s.bestFirstNine, s.bestLegDarts], [501, 55, 60, 24]);
  assert.deepEqual([s.sessions, s.highestCheckout], [3, 121]);
});

test('the setup played most wins, the newest on a tie', () => {
  const a = [x01(301, { average: 40 }), x01(301, { average: 45 }), x01(501, { average: 70 })];
  const bests = computePracticeSummary(a).x01;
  assert.deepEqual([bests.setup.startingScore, bests.bestAverage], [301, 45]);
  assert.equal(bests.bestAverageAt, a[1].finishedAt);
  const tie = [x01(301), x01(501)];
  assert.equal(computePracticeSummary(tie).x01.setup.startingScore, 501);
  assert.equal(computePracticeSummary([...tie].reverse()).x01.setup.startingScore, 501);
});

test('a short session counts only with a leg won', () => {
  const s = (stats) => computePracticeSummary([x01(501, stats)]).x01.bestAverage;
  assert.equal(s({ legs: 0, totalDarts: 9, average: 100 }), null);
  assert.equal(s({ legs: 0, totalDarts: 30, average: 61 }), 61);
  assert.equal(s({ legs: 1, totalDarts: 15, average: 100 }), 100);
});

test('only 121 starts: no average, 180s still counted', () => {
  const s = computePracticeSummary([x01(121, { oneEighties: 1, average: 90 })]).x01;
  assert.deepEqual([s.setup, s.bestAverage, s.bestLegDarts, s.bestAverageAt, s.oneEighties], [null, null, null, null, 1]);
});

test('checkout ranges are not mixed', () => {
  const s = computePracticeSummary([
    checkout(LOW, { hitPercent: 20, bestStreak: 2 }), checkout(LOW, { hitPercent: 30, bestStreak: 3 }),
    checkout(DOUBLES, { hitPercent: 80, bestStreak: 9 })
  ]).checkout;
  assert.deepEqual([s.setup, s.bestHitPercent, s.bestStreak], [LOW, 30, 3]);
});

test('Around the Clock segments are not mixed', () => {
  const singles = { mode: 'singles', includeBull: true };
  const doubles = { mode: 'doubles', includeBull: true };
  const s = computePracticeSummary([
    atc(doubles, { totalDarts: 150, seconds: 900 }), atc(doubles, { totalDarts: 140, seconds: 950 }),
    atc(singles, { totalDarts: 40, seconds: 100 }), atc(doubles, { totalDarts: 5, seconds: 5, targetsCompleted: 1 })
  ]).aroundTheClock;
  assert.deepEqual([s.setup, s.fewestDarts, s.fastestSeconds], [doubles, 140, 900]);
});

test('setup names', () => {
  assert.equal(sessionSetup(x01(501)), '501');
  assert.equal(sessionSetup(x01(170)), null);
  assert.equal(sessionSetup(checkout(DOUBLES)), 'doubles');
  assert.equal(sessionSetup(checkout(LOW)), '2-60');
  assert.equal(sessionSetup(atc({ mode: 'singles', includeBull: true })), 'singles+bull');
  assert.equal(sessionSetup(atc({ mode: 'doubles', includeBull: false })), 'doubles');
  assert.equal(sessionSetup({ game: 'cricket' }), '');
});

test('strongest bot beaten', () => {
  const cricket = (kind, level, won) => ({ id: String(++clock), game: 'cricket', finishedAt: clock, settings: { opponent: { kind, level } }, stats: { won, totalDarts: 30, mpr: 2 } });
  const list = [cricket('bot', 3, true), cricket('bot', 1, true), cricket('bot', 6, false), cricket('human', null, true)];
  assert.equal(computePracticeSummary(list).cricket.strongestBot, 3);
  assert.equal(computePracticeSummary([cricket('human', null, true)]).cricket.strongestBot, null);
});

test('no sessions', () => {
  assert.equal(computePracticeSummary([]).sessions, 0);
  assert.equal(computePracticeSummary(null).x01.setup, null);
});

test('hardest finishes need two misses', () => {
  const miss = (target) => ({ target, hit: false, bust: false, dartsUsed: 3 });
  const state = { ...createCheckoutTrainer(), attempts: [miss(40), miss(32), miss(32), miss(60)] };
  assert.deepEqual(checkoutStats(state).hardest, [{ target: 32, misses: 2 }]);
});
