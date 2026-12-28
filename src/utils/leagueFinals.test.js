// Run with: node --test src/utils/leagueFinals.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import en from '../locales/en.json' with { type: 'json' };
import sk from '../locales/sk.json' with { type: 'json' };
import {
  FINAL_KINDS, isFinalsFormat, finalsQualifierCount, pickFinalsPlayers, pickBFinalPlayers,
  firstRoundLosers, seedOrderFor, sortBySeedOrder, seasonChampion
} from './leagueFinals.js';

const p = (id) => ({ id, name: id });
const [A, B, C, D, E, F] = ['A', 'B', 'C', 'D', 'E', 'F'].map(p);
const lb = [A, B, C, D, E].map((player) => ({ player }));
const member = (player, isActive = true) => ({ player, isActive });

test('every kind of closing tournament has its texts in both languages', () => {
  for (const key of Object.values(FINAL_KINDS).flatMap(Object.values)) {
    for (const locale of [en, sk]) {
      assert.equal(typeof key.split('.').reduce((node, part) => node?.[part], locale), 'string', key);
    }
  }
});

test('format and qualifier count', () => {
  assert.equal(isFinalsFormat({ scoringRules: { format: 'finals' } }), true);
  assert.equal(isFinalsFormat({ scoringRules: {} }), false);
  assert.equal(finalsQualifierCount({ scoringRules: {} }), 8);
  assert.equal(finalsQualifierCount({ scoringRules: { finalsQualifiers: 1 } }), 2);
  assert.equal(finalsQualifierCount({ scoringRules: { finalsQualifiers: 99 } }), 32);
  assert.equal(finalsQualifierCount({ scoringRules: { finalsQualifiers: '4' } }), 4);
});

test('main Finals: top N active players on the table', () => {
  const members = [member(A), member(B), member(C, false), member(D), member(E), member(F)];
  assert.deepEqual(pickFinalsPlayers(lb, members, 3), [A, B, D]);
});

test('B Final without a main Finals: everyone active outside the top N', () => {
  const members = [member(A), member(B), member(C), member(D), member(E, false), member(F)];
  // F is a member with no table row: still eligible, after the ranked ones
  assert.deepEqual(pickBFinalPlayers(lb, members, 2, null, []), [C, D, F]);
});

test('B Final with a main Finals: its non-players plus its first-round losers', () => {
  const members = [A, B, C, D, E, F].map((x) => member(x));
  // main = A, B, C, F (manager swapped F in for D); B lost round 1
  assert.deepEqual(pickBFinalPlayers(lb, members, 4, [A, B, C, F], [B]), [B, D, E]);
});

test('first-round losers skip byes and unfinished matches', () => {
  const rounds = [
    { matches: [
      { status: 'completed', player1: A, player2: D, result: { winner: 'A' } },
      { status: 'completed', player1: B, player2: null, result: { winner: 'B' } },
      { status: 'in_progress', player1: C, player2: E, result: null },
      { status: 'completed', player1: F, player2: E, result: { winner: 'E' } }
    ] },
    { matches: [{ status: 'completed', player1: A, player2: E, result: { winner: 'A' } }] }
  ];
  assert.deepEqual(firstRoundLosers(rounds), [D, F]);
  assert.deepEqual(firstRoundLosers([]), []);
});

test('seed order follows league rank, unranked last by name', () => {
  const Zed = { id: 'Zed', name: 'Zed' };
  const Amy = { id: 'Amy', name: 'Amy' };
  assert.deepEqual(seedOrderFor([D, Zed, A, Amy], lb), ['A', 'D', 'Amy', 'Zed']);
  assert.deepEqual(sortBySeedOrder([C, A, B], ['B', 'C']), [B, C, A]);
  assert.deepEqual(sortBySeedOrder([C, A, B]), [A, B, C]);
});

test('champion: Finals podium first, table leader otherwise', () => {
  assert.equal(seasonChampion({ podium: [{ name: 'F' }], standings: [{ name: 'T' }] }).name, 'F');
  assert.equal(seasonChampion({ standings: [{ name: 'T' }] }).name, 'T');
  assert.equal(seasonChampion({ podium: null, standings: [{ name: 'T' }] }).name, 'T');
  assert.equal(seasonChampion(null), undefined);
});

test('playoff-only qualifiers (the bracket order) follow the stored seed order', async () => {
  const { getQualifyingPlayers } = await import('./qualifiers.js');
  const players = [C, A, B];
  assert.deepEqual(getQualifyingPlayers({ tournamentType: 'playoff_only', players, playoffSettings: { seedOrder: ['B', 'C', 'A'] } }), [B, C, A]);
  assert.deepEqual(getQualifyingPlayers({ tournamentType: 'playoff_only', players, playoffSettings: {} }), [A, B, C]);
});
