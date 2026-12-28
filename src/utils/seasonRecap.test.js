// Run with: node --test src/utils/seasonRecap.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPointsRace, raceTicks, roundWinners, roundsWon, seasonRounds, spreadLabels } from './seasonRecap.js';

const row = (id, points) => ({ player_id: id, name: id, points });
const res = (tournament_id, player_id, points_awarded, placement = 2) => ({ tournament_id, player_id, points_awarded, placement });
const round = (id, kind = 'round') => ({ id, name: id, kind });
const valuesOf = (race) => Object.fromEntries(race.series.map(s => [s.player.id, s.values]));

test('season rounds: completed ones of that season, oldest first, Finals unnumbered', () => {
  const tour = (id, day, extra = {}) => ({ id, name: id, status: 'completed', season_id: 's1', created_at: `2026-01-0${day}`, ...extra });
  const rounds = seasonRounds([
    tour('final', 4, { league_final: 'main' }),
    tour('r2', 3, { startsAt: '2026-02-01' }),
    tour('other', 2, { season_id: 's2' }),
    tour('unplayed', 2, { status: 'open_for_registration' }),
    tour('r1', 1)
  ], 's1');
  assert.deepEqual(rounds.map(r => [r.id, r.kind, r.number, r.date]), [
    ['r1', 'round', 1, '2026-01-01'],
    ['r2', 'round', 2, '2026-02-01'],
    ['final', 'main', null, '2026-01-04']
  ]);
});

test('points add up round by round; a missed round keeps the line flat', () => {
  const race = buildPointsRace({
    standings: [row('A', 15), row('B', 7)],
    rounds: [round('r1'), round('r2'), round('r3')],
    results: [res('r1', 'A', 5), res('r1', 'B', 7), res('r2', 'A', 10)]
  });
  assert.deepEqual(valuesOf(race), { A: [5, 15, 15], B: [7, 7, 7] });
  assert.deepEqual(race.steps.map(s => s.id), ['r1', 'r2', 'r3']);
});

test('a bonus or a later edited round adds one last step at the official total', () => {
  const race = buildPointsRace({
    standings: [row('A', 20), row('B', 7), row('C', 3)],
    rounds: [round('r1'), round('r2')],
    results: [res('r1', 'A', 5), res('r2', 'A', 10), res('r1', 'B', 7), res('r2', 'C', 4)]
  });
  assert.deepEqual(race.steps.at(-1), { id: 'final', kind: 'final' });
  assert.deepEqual(valuesOf(race), { A: [5, 15, 20], B: [7, 7, 7], C: [0, 4, 3] });
});

test('the Finals is a step only when it gave points, the B Final never is', () => {
  const standings = [row('A', 10)];
  const rounds = [round('r1'), round('r2'), round('f', 'main'), round('b', 'b')];
  const base = [res('r1', 'A', 4), res('r2', 'A', 6)];
  const without = buildPointsRace({ standings, rounds, results: [...base, res('f', 'A', 0), res('b', 'A', 0)] });
  assert.deepEqual(without.steps.map(s => s.id), ['r1', 'r2']);
  const counted = buildPointsRace({ standings: [row('A', 15)], rounds, results: [...base, res('f', 'A', 5)] });
  assert.deepEqual(counted.steps.map(s => s.id), ['r1', 'r2', 'f']);
  assert.deepEqual(valuesOf(counted), { A: [4, 10, 15] });
});

test('only the top players, in table order', () => {
  const race = buildPointsRace({
    standings: ['A', 'B', 'C'].map(id => row(id, 0)), rounds: [round('r1'), round('r2')], results: [], top: 2
  });
  assert.deepEqual(race.series.map(s => s.player.id), ['A', 'B']);
});

test('nothing to draw with fewer than two rounds or an empty table', () => {
  assert.equal(buildPointsRace({ standings: [row('A', 5)], rounds: [round('r1'), round('b', 'b')], results: [] }), null);
  assert.equal(buildPointsRace({ standings: [], rounds: [round('r1'), round('r2')], results: [] }), null);
});

test('winners per round; rounds won leave Finals out', () => {
  const results = [res('r1', 'A', 5, 1), res('r1', 'B', 3, 2), res('r2', 'A', 5, 1), res('f', 'B', 0, 1)];
  const winners = roundWinners(results);
  assert.equal(winners.get('r1'), 'A');
  assert.equal(winners.get('f'), 'B');
  assert.equal(winners.get('r3'), undefined);
  assert.deepEqual([...roundsWon([round('r1'), round('r2'), round('r3'), round('f', 'main')], results)], [['A', 2]]);
});

test('ticks cover zero and every value, penalties included', () => {
  assert.deepEqual(raceTicks([10, 84]), [0, 50, 100]);
  assert.deepEqual(raceTicks([-3, 14]), [-5, 0, 5, 10, 15]);
  assert.deepEqual(raceTicks([0, 0]), [0, 1]);
});

test('labels keep their order and distance and stay inside', () => {
  assert.deepEqual(spreadLabels([10, 50, 90], 12, 100), [10, 50, 90]);
  assert.deepEqual(spreadLabels([98, 98, 98], 12, 100), [76, 88, 100]);
  assert.deepEqual(spreadLabels([5, 0, 6], 12, 100), [12, 0, 24]);
});
