// Run with: node --test src/utils/draftGroups.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { matchCount, movePlayer, sheetColumns, swapPlayers, syncPlayers, tooSmallGroup } from './draftGroups.js';

const G = (id, ...ids) => ({ id, name: `Group ${id}`, players: ids.map((p) => ({ id: p, name: `P${p}` })) });
const ids = (groups) => groups.map((g) => g.players.map((p) => p.id));
const two = () => [G('A', 1, 2), G('B', 3, 4)];

test('move puts the player last in the other group and leaves the original alone', () => {
  const before = two();
  assert.deepEqual(ids(movePlayer(before, 1, 'B')), [[2], [3, 4, 1]]);
  assert.deepEqual(ids(before), [[1, 2], [3, 4]]);
});

test('an emptied group stays on the sheet', () => {
  const after = movePlayer(movePlayer(two(), 1, 'B'), 2, 'B');
  assert.deepEqual(ids(after), [[], [3, 4, 1, 2]]);
  assert.equal(after[0].name, 'Group A');
});

test('a move that makes no sense changes nothing', () => {
  assert.deepEqual(movePlayer(two(), 1, 'A'), two());
  assert.deepEqual(movePlayer(two(), 99, 'B'), two());
  assert.deepEqual(movePlayer(two(), 1, 'Z'), two());
});

test('swapped players take each other\'s position', () => {
  const before = two();
  assert.deepEqual(ids(swapPlayers(before, 1, 4)), [[4, 2], [3, 1]]);
  assert.deepEqual(ids(before), [[1, 2], [3, 4]]);
});

test('no swap inside one group or with an unknown player', () => {
  assert.deepEqual(swapPlayers(two(), 1, 2), two());
  assert.deepEqual(swapPlayers(two(), 1, 99), two());
});

test('of two players with the same name only the chosen one moves', () => {
  const groups = [
    { id: 'A', name: 'Group A', players: [{ id: 1, name: 'Ján' }, { id: 2, name: 'Ján' }] },
    { id: 'B', name: 'Group B', players: [{ id: 3, name: 'Eva' }] },
  ];
  assert.deepEqual(ids(movePlayer(groups, 2, 'B')), [[1], [3, 2]]);
  assert.deepEqual(ids(swapPlayers(groups, 2, 3)), [[1, 3], [2]]);
});

test('only a group with exactly one player is too small', () => {
  assert.equal(tooSmallGroup([G('A', 1, 2), G('B')]), undefined);
  assert.equal(tooSmallGroup([G('A', 1), G('B', 2, 3, 4)]).id, 'A');
});

test('columns and matches', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9].map(sheetColumns), [1, 2, 3, 4, 3, 3, 4, 4, 3]);
  assert.equal(matchCount([G('A', 1, 2, 3, 4), G('B', 5, 6, 7), G('C')]), 9);
});

const roster = (...list) => list.map((id) => ({ id, name: `P${id}` }));

test('the same players in any order leave the draw untouched', () => {
  const before = two();
  assert.equal(syncPlayers(before, roster(4, 3, 2, 1)), before);
});

test('new players fill the smallest groups, everyone else stays put', () => {
  const before = [G('A', 1, 2, 3), G('B', 4, 5)];
  assert.deepEqual(ids(syncPlayers(before, roster(1, 2, 3, 4, 5, 6, 7))), [[1, 2, 3, 7], [4, 5, 6]]);
  assert.deepEqual(ids(before), [[1, 2, 3], [4, 5]]);
});

test('a player who left disappears from the draw', () => {
  assert.deepEqual(ids(syncPlayers(two(), roster(1, 2, 4))), [[1, 2], [4]]);
});

test('one player replaced by another is noticed although the count is the same', () => {
  assert.deepEqual(ids(syncPlayers(two(), roster(1, 2, 3, 5))), [[1, 2], [3, 5]]);
});

test('a group emptied on purpose gets a new player only when it is the only one', () => {
  assert.deepEqual(ids(syncPlayers([G('A'), G('B', 1, 2)], roster(1, 2, 3))), [[], [1, 2, 3]]);
  assert.deepEqual(ids(syncPlayers([G('A')], roster(1))), [[1]]);
});
