// Run with: node --test src/lib/practiceStorage.test.js
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import * as storage from './practiceStorage.js';
import { createSoloX01, applyDart, dartFromInput, undo } from './x01Engine.js';

const {
  saveActiveSession, loadActiveSession, appendHistory, loadHistory, mergeHistory, markSynced,
  countPendingSync, removeHistoryEntry, clearHistory, removeAccountHistory, syncedIds, storedAccountId
} = storage;

const data = new Map();
globalThis.localStorage = {
  getItem: (k) => (data.has(k) ? data.get(k) : null),
  setItem: (k, v) => { data.set(k, String(v)); },
  removeItem: (k) => { data.delete(k); }
};
beforeEach(() => data.clear());

let clock = 0;
const entry = (id, extra = {}) => ({ id, game: 'x01', settings: {}, stats: {}, finishedAt: ++clock, ...extra });
const ids = (list) => list.map((e) => e.id).sort();

const T20 = dartFromInput(20, 'triple');
const S20 = dartFromInput(20);
const leg501 = [...Array(7).fill(T20), S20, S20, dartFromInput(1), dartFromInput(20, 'double')]; // 420+40+1+40

test('a long solo session is saved small, with the last 10 undo steps', () => {
  let state = createSoloX01({ startingScore: 501, legsTarget: null });
  // 60 darts a leg (misses first), like a real 25-average leg
  const slowLeg = [...Array(48).fill(dartFromInput(0)), ...leg501];
  for (let i = 0; i < 20; i++) for (const dart of slowLeg) state = applyDart(state, dart).state;
  assert.equal(state.legs.length, 20);
  const inMemory = state.undoStack.length;

  saveActiveSession('x01', state);

  assert.ok(data.get('dartlead-practice-active').length < 2_000_000, `${data.get('dartlead-practice-active').length} characters`);
  const loaded = loadActiveSession().state;
  assert.equal(loaded.undoStack.length, 10);
  const { undoStack: a, ...back } = undo(loaded);
  const { undoStack: b, ...expected } = undo(state);
  assert.deepEqual(back, JSON.parse(JSON.stringify(expected)));
  assert.equal(a.length, 9);
  assert.equal(b.length, inMemory - 1);
  assert.equal(state.undoStack.length, inMemory);
});

test('a state without undo steps can be saved', () => {
  saveActiveSession('x01', { settings: {} });
  assert.deepEqual(loadActiveSession().state.settings, {});
});

test('each account sees its own sessions and the ones without an account', () => {
  appendHistory(entry('a', { owner: 'A' }));
  appendHistory(entry('b', { owner: 'B' }));
  appendHistory(entry('none'));
  assert.deepEqual(ids(loadHistory('A')), ['a', 'none']);
  assert.deepEqual(ids(loadHistory('B')), ['b', 'none']);
  assert.deepEqual(ids(loadHistory(null)), ['none']);
  assert.deepEqual(ids(loadHistory()), ['none']);
});

test('uploaded sessions without an owner are hidden when signed out', () => {
  appendHistory(entry('old', { synced: true }));
  assert.deepEqual(ids(loadHistory(null)), []);
  assert.deepEqual(ids(loadHistory('A')), ['old']);
});

test('a complete sync drops what is no longer in the account', () => {
  appendHistory(entry('deleted', { owner: 'A', synced: true }));
  appendHistory(entry('someoneElses', { synced: true }));
  appendHistory(entry('kept', { synced: true, stats: { local: true } }));
  const remote = [entry('kept'), entry('otherDevice')];
  assert.deepEqual(ids(mergeHistory('A', remote, new Set())), ['deleted', 'kept', 'otherDevice', 'someoneElses']);
  const merged = mergeHistory('A', remote, syncedIds('A'));
  assert.deepEqual(ids(merged), ['kept', 'otherDevice']);
  assert.ok(merged.every((e) => e.owner === 'A' && e.synced));
  assert.deepEqual(merged.find((e) => e.id === 'kept').stats, { local: true });
  assert.deepEqual(merged.map((e) => e.finishedAt), merged.map((e) => e.finishedAt).sort((x, y) => y - x));
});

test('a session that finished during the sync stays', () => {
  appendHistory(entry('justNow', { owner: 'A' }));
  assert.deepEqual(ids(mergeHistory('A', [], syncedIds('A'))), ['justNow']);
});

test('a session that finished and uploaded during the download stays', () => {
  appendHistory(entry('deletedElsewhere', { owner: 'A', synced: true }));
  const before = syncedIds('A');
  appendHistory(entry('justNow', { owner: 'A' }));
  markSynced(['justNow'], 'A');
  assert.deepEqual(ids(mergeHistory('A', [], before)), ['justNow']);
});

test('the account is known from the stored login, also when it could not be refreshed', () => {
  assert.equal(storedAccountId('login'), undefined);
  data.set('login', JSON.stringify({ access_token: 'x', expires_at: 1, user: { id: 'A' } }));
  assert.equal(storedAccountId('login'), 'A');
  data.set('login', 'not json');
  assert.equal(storedAccountId('login'), undefined);
});

test('a sync leaves the other account alone', () => {
  appendHistory(entry('b1', { owner: 'B', synced: true }));
  appendHistory(entry('b2', { owner: 'B' }));
  mergeHistory('A', [entry('a1')], syncedIds('A'));
  assert.deepEqual(ids(loadHistory('B')), ['b1', 'b2']);
});

test('uploading gives a session its owner', () => {
  appendHistory(entry('one'));
  assert.equal(countPendingSync('A'), 1);
  markSynced(['one'], 'A');
  assert.equal(countPendingSync('A'), 0);
  assert.deepEqual(ids(loadHistory('A')), ['one']);
  assert.deepEqual(ids(loadHistory('B')), []);
});

test('waiting uploads are counted per account', () => {
  appendHistory(entry('b', { owner: 'B' }));
  assert.equal(countPendingSync('A'), 0);
  assert.equal(countPendingSync('B'), 1);
});

test('remove and clear touch only what the person sees', () => {
  appendHistory(entry('b', { owner: 'B' }));
  appendHistory(entry('a1', { owner: 'A' }));
  appendHistory(entry('a2', { owner: 'A' }));
  assert.deepEqual(ids(removeHistoryEntry('a1', 'A')), ['a2']);
  assert.deepEqual(ids(removeHistoryEntry('b', 'A')), ['a2']);
  clearHistory('A');
  assert.deepEqual(ids(loadHistory('A')), []);
  assert.deepEqual(ids(loadHistory('B')), ['b']);
});

test('clearing while signed out leaves uploaded sessions', () => {
  appendHistory(entry('a', { owner: 'A' }));
  appendHistory(entry('old', { synced: true }));
  appendHistory(entry('mine'));
  clearHistory(null);
  assert.deepEqual(ids(loadHistory('A')), ['a', 'old']);
});

test('deleting an account removes its sessions from the device', () => {
  appendHistory(entry('a', { owner: 'A' }));
  appendHistory(entry('old', { synced: true }));
  appendHistory(entry('b', { owner: 'B' }));
  appendHistory(entry('signedOut'));
  removeAccountHistory('A');
  assert.deepEqual(ids(loadHistory('A')), ['signedOut']);
  assert.deepEqual(ids(loadHistory('B')), ['b', 'signedOut']);
});

test('the history limit does not push out another account', () => {
  appendHistory(entry('b', { owner: 'B' }));
  for (let i = 0; i < 3; i++) appendHistory(entry(`a${i}`, { owner: 'A' }));
  mergeHistory('A', Array.from({ length: 1001 }, (_, i) => entry(`r${i}`)), syncedIds('A'));
  assert.equal(loadHistory('A').length, 1000);
  assert.deepEqual(ids(loadHistory('B')), ['b']);
});
