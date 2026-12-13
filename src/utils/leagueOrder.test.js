// Run with: node --test src/utils/leagueOrder.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_TIEBREAKERS, leagueTiebreakers, compareLeagueRows } from './leagueOrder.js';

const row = (name, totalPoints, extra = {}) => ({
  player: { id: name, name }, totalPoints, tournamentsPlayed: 0, legsWon: 0, legsLost: 0,
  bestPlacement: null, avgPlacement: null, ...extra
});
const order = (rows, keys) => [...rows].sort((a, b) => compareLeagueRows(a, b, keys)).map((r) => r.player.name);

test('setting: default, unknown keys dropped, duplicates removed', () => {
  assert.deepEqual(leagueTiebreakers({}), DEFAULT_TIEBREAKERS);
  assert.deepEqual(leagueTiebreakers(null), DEFAULT_TIEBREAKERS);
  assert.deepEqual(leagueTiebreakers({ tiebreakers: ['appearances', 'nope', 'appearances', 'legsWon'] }), ['appearances', 'legsWon']);
  assert.deepEqual(leagueTiebreakers({ tiebreakers: [] }), []);
});

test('points first, then the configured keys in order', () => {
  const a = row('A', 10, { tournamentsPlayed: 3, legsWon: 20, legsLost: 5 });
  const b = row('B', 10, { tournamentsPlayed: 5, legsWon: 10, legsLost: 10 });
  const c = row('C', 12);
  assert.deepEqual(order([a, b, c], ['legDifference', 'legsWon']), ['C', 'A', 'B']);
  assert.deepEqual(order([a, b, c], ['appearances', 'legDifference']), ['C', 'B', 'A']);
});

test('placements: lower is better, none ranks last; name breaks the rest', () => {
  const a = row('Ann', 5, { bestPlacement: 2, avgPlacement: 4.5 });
  const b = row('Bob', 5, { bestPlacement: 1, avgPlacement: 6 });
  const c = row('Cid', 5);
  assert.deepEqual(order([c, a, b], ['bestPlacement']), ['Bob', 'Ann', 'Cid']);
  assert.deepEqual(order([c, a, b], ['avgPlacement']), ['Ann', 'Bob', 'Cid']);
  assert.deepEqual(order([c, b, a], []), ['Ann', 'Bob', 'Cid']);
});
