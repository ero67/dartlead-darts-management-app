// Run with: node --test src/utils/walkover.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { isWalkover, openMatchesOf, walkoverResult } from './walkover.js';
import { getQualifyingPlayers } from './qualifiers.js';
import { buildClonePrefill } from './cloneTournament.js';
import { biggestUpset } from './upsets.js';
import { assignGroupScorers, assignPlayoffScorers } from './scorerAssignment.js';

const P = (id) => ({ id, name: id });
const match = (id, a, b, extra) => ({ id, player1: P(a), player2: P(b), status: 'pending', ...extra });

test('the absent player loses to zero, whichever side they are on', () => {
  const m = match('m', 'A', 'B');
  assert.deepEqual(walkoverResult(m, 'A', 3), { winner: 'B', player1Legs: 0, player2Legs: 3, walkover: true });
  assert.deepEqual(walkoverResult(m, 'B', 2), { winner: 'A', player1Legs: 2, player2Legs: 0, walkover: true });
  assert.equal(isWalkover({ result: walkoverResult(m, 'A', 3) }), true);
  assert.equal(isWalkover(m), false);
  assert.equal(isWalkover({ result: { winner: 'A' } }), false);
});

test('open matches: unplayed group matches and the current playoff match, nothing already played', () => {
  const tournament = {
    groups: [{ matches: [
      match('g1', 'A', 'B', { status: 'completed', result: { winner: 'A' } }),
      match('g2', 'C', 'A'),
      match('g3', 'A', 'D', { status: 'in_progress' }),
      match('g4', 'B', 'C')
    ] }],
    playoffs: { rounds: [
      { matches: [match('p1', 'A', 'E'), match('p2', 'B', 'C')] },
      { matches: [match('f', 'A', 'B', { player2: null }), match('t', 'A', 'C', { isThirdPlaceMatch: true })] }
    ] },
    // The matches row is newer than the bracket's copy.
    playoffMatches: [match('p1', 'A', 'E', { status: 'completed', result: { winner: 'A' } })]
  };
  assert.deepEqual(openMatchesOf(tournament, 'A').map((m) => m.id), ['g2', 'g3', 't']);
  assert.equal(openMatchesOf(tournament, 'A')[2].isThirdPlaceMatch, true);
  assert.deepEqual(openMatchesOf({}, 'A'), []);
});

const standings = (...ids) => ids.map((id, i) => ({ player: P(id), matchesWon: 9 - i, legsWon: 0, legsLost: 0, average: 0 }));
const ids = (t) => getQualifyingPlayers(t).map((p) => p.id).sort().join('');

test('a player who left does not qualify and the next one moves up', () => {
  const groups = [{ id: 'g', standings: standings('A', 'B', 'C') }, { id: 'h', standings: standings('D', 'E', 'F') }];
  const perGroup = { qualificationMode: 'perGroup', playersPerGroup: 2 };
  assert.equal(ids({ groups, playoffSettings: perGroup }), 'ABDE');
  assert.equal(ids({ groups, playoffSettings: { ...perGroup, withdrawnPlayers: ['A'] } }), 'BCDE');
  assert.equal(ids({ groups, playoffSettings: { qualificationMode: 'totalPlayers', totalPlayersToAdvance: 4, withdrawnPlayers: ['E'] } }), 'ABDF');
  assert.equal(ids({ tournamentType: 'playoff_only', players: [P('A'), P('B')], playoffSettings: { withdrawnPlayers: ['A'] } }), 'B');
});

test('a copied tournament starts with nobody marked as left', () => {
  const source = { name: 'Round 1', playoffSettings: { enabled: true, withdrawnPlayers: ['A'] } };
  assert.deepEqual(buildClonePrefill(source, 'copy').playoffSettings, { enabled: true });
  assert.deepEqual(source.playoffSettings.withdrawnPlayers, ['A']);
});

test('a walkover is no upset', () => {
  const won = { winner: 'weak', player1Legs: 3, player2Legs: 0 };
  const m = match('m', 'weak', 'strong', { status: 'completed', legsToWin: 3, result: won });
  const strengths = { weak: 40, strong: 70 };
  assert.equal(biggestUpset([m], strengths)?.winner.id, 'weak');
  assert.equal(biggestUpset([{ ...m, result: { ...won, walkover: true } }], strengths), null);
});

test('nobody absent is suggested as scorer', () => {
  const groups = [{ players: ['A', 'B', 'C', 'D'].map(P), matches: [match('m1', 'A', 'B')] }];
  assert.equal(assignGroupScorers(groups).get('m1').id, 'C');
  assert.equal(assignGroupScorers(groups, ['C']).get('m1').id, 'D');
  const semis = [match('s1', 'A', 'B', { status: 'completed', result: { winner: 'A', walkover: true } }),
    match('s2', 'C', 'D', { status: 'completed', result: { winner: 'C' } })];
  const playoffs = { rounds: [{ matches: semis }, { matches: [match('f', 'A', 'C')] }] };
  assert.equal(assignPlayoffScorers(playoffs).get('f').id, 'D');
});
