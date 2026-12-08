#!/usr/bin/env node
// Self-check for what live cards and the live match window show, built from a
// match row's live_state (no database):
//   node scripts/check-live-match-stats.mjs
import assert from 'node:assert/strict';
import { liveX01Stats, liveStatsLine } from '../src/utils/liveMatchStats.js';

// 501, first to 3, 1–1 in legs, leg 3 being played.
const p1 = { legs: 1, currentScore: 141, totalScore: 1123, totalDarts: 54, legDarts: 12, oneEighties: 1,
  visitScores: [180, 100, 140, 60, 60], checkouts: [{ leg: 1, checkout: 40, darts: 2, totalDarts: 21 }],
  legDetails: [{ leg: 1, darts: 21, checkout: 40, isWin: true }, { leg: 2, darts: 24, isWin: false }] };
const p2 = { legs: 1, currentScore: 345, totalScore: 881, totalDarts: 51, legDarts: 9, oneEighties: 0,
  visitScores: [121, 45, 26, 85], checkouts: [32],
  legDetails: [{ leg: 1, darts: 21, isWin: false }, { leg: 2, darts: 24, checkout: 32, isWin: true }] };
const visitLog = [[1, 0, 180], [1, 1, 121], [2, 1, 60], [2, 0, 45], [2, 1, 0],
  [3, 0, 60], [3, 1, 45], [3, 0, 100], [3, 1, 26], [3, 0, 140], [3, 1, 85], [3, 0, 60]];
const row = { game_type: 'x01', starting_score: 501, current_leg: 3,
  player1_legs: 1, player2_legs: 1, player1_current_score: 141, player2_current_score: 345,
  live_state: { legScores: { player1: p1, player2: p2 }, visitLog } };

// Fixture builders: columns always agree with live_state, so the row is trusted.
const build = ({ a = p1, b = p2, log = visitLog, leg = 3 } = {}) => ({
  ...row, current_leg: leg,
  player1_legs: a.legs, player2_legs: b.legs,
  player1_current_score: a.currentScore, player2_current_score: b.currentScore,
  live_state: { legScores: { player1: a, player2: b }, visitLog: log }
});
const withLog = (log, { p1CurrentScore, p1LegDarts }) => build({ a: { ...p1, currentScore: p1CurrentScore, legDarts: p1LegDarts }, log });
const newLeg = () => build({ a: { ...p1, legs: 2, currentScore: 501, legDarts: 0 }, b: { ...p2, currentScore: 501, legDarts: 0 }, leg: 4 });
const notThrown = () => build({ b: { ...p2, totalScore: 0, totalDarts: 0, legDarts: 0, currentScore: 501, visitScores: [], checkouts: [] },
  log: visitLog.filter(([, p]) => p === 0) });

const s = liveX01Stats(row);
assert.equal(s.currentLeg, 3);
assert.equal(s.players[0].average, 1123 / 54 * 3);
assert.equal(s.players[0].legAverage, 90); // (501-141)/12*3
assert.equal(s.players[0].legDarts, 12);
assert.equal(s.players[0].hundredPlus, 3);
assert.equal(s.players[0].oneEighties, 1);
assert.equal(s.players[0].bestVisit, 180);
assert.equal(s.players[0].highestCheckout, 40);
assert.equal(s.players[1].highestCheckout, 32); // number-form checkout
assert.deepEqual(s.legs.map((l) => l.leg), [1, 2, 3]);
assert.deepEqual([s.legs[0].winner, s.legs[0].winnerDarts], [0, 21]);
assert.deepEqual([s.legs[1].winner, s.legs[1].winnerDarts], [1, 24]);
assert.equal(s.legs[2].winner, null);
assert.deepEqual(s.legs[2].visits[0], [{ score: 60, left: 441 }, { score: 100, left: 341 }, { score: 140, left: 201 }, { score: 60, left: 141 }]);
assert.deepEqual(s.legs[2].visits[1], [{ score: 45, left: 456 }, { score: 26, left: 430 }, { score: 85, left: 345 }]);
// Bust: 0 scored, score left unchanged.
assert.deepEqual(s.legs[1].visits[1], [{ score: 60, left: 441 }, { score: 0, left: 441 }]);
// Undo: the log without its last visit drops it.
assert.equal(liveX01Stats(withLog(visitLog.slice(0, -1), { p1CurrentScore: 201, p1LegDarts: 9 })).legs[2].visits[0].length, 3);
// First visit of a new leg: no leg average, empty table for that leg.
const fresh = liveX01Stats(newLeg());
assert.equal(fresh.players[0].legAverage, null);
assert.equal(fresh.players[0].legDarts, 0);
assert.deepEqual(fresh.legs[3].visits, [[], []]);
// A player who has not thrown in the match.
assert.equal(liveX01Stats(notThrown()).players[1].average, null);
assert.equal(liveX01Stats(notThrown()).players[1].bestVisit, null);
assert.equal(liveX01Stats(notThrown()).players[1].highestCheckout, null);
// Untrusted rows: nothing rather than wrong numbers.
assert.equal(liveX01Stats({ ...row, live_state: null }), null);
assert.equal(liveX01Stats({ ...row, player1_legs: 2 }), null); // stale: columns moved on
assert.equal(liveX01Stats({ ...row, game_type: 'cricket' }), null);
// The scorer's new-leg sync writes only legs + currentScore: trusted columns,
// but no totals; showing it would blank averages and leg winners.
const thin = { ...build({ leg: 4 }), player1_legs: 2, player1_current_score: 501, player2_current_score: 501 };
thin.live_state = { legScores: { player1: { legs: 2, currentScore: 501 }, player2: { legs: 1, currentScore: 501 } } };
assert.equal(liveX01Stats(thin), null);
// Match decided: the legs reached legs_to_win (the row's status may lag behind).
assert.equal(s.isDecided, false);
const won = liveX01Stats(build({ a: { ...p1, legs: 3, currentScore: 0, legDetails: [...p1.legDetails, { leg: 3, darts: 12, isWin: true }] }, b: { ...p2, legDetails: [...p2.legDetails, { leg: 3, darts: 12, isWin: false }] } }));
assert.equal(won.isDecided, true); // default first to 3
assert.deepEqual([won.legs[2].winner, won.legs[2].winnerDarts], [0, 12]); // leg-completion snapshot: current leg already won
// The card / scoreboard line; parts without a value are left out.
const tFake = (k, p) => ({ 'liveMatches.avg': 'avg', 'liveMatches.legAvg': 'leg', 'liveMatches.dartsCount': `${p?.count} darts` })[k];
assert.equal(liveStatsLine(s.players[0], tFake), 'avg 62.4 · 12 darts');
assert.equal(liveStatsLine(s.players[0], tFake, { withLeg: true }), 'avg 62.4 · leg 90.0 · 12 darts');
assert.equal(liveStatsLine(fresh.players[0], tFake, { withLeg: true }), 'avg 62.4 · 0 darts');
assert.equal(liveStatsLine(liveX01Stats(notThrown()).players[1], tFake), null); // not thrown yet: no line
assert.equal(liveStatsLine(undefined, tFake), null);
console.log('live match stats: ok');
