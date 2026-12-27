// Run with: node --test src/utils/releaseNews.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { NEWS_SEEN_KEY, unseenNotes, readSeenDate, markNewsSeen } from './releaseNews.js';
import { releaseNotes } from '../data/releaseNotes.js';

const notes = [{ date: '2026-12-25' }, { date: '2026-12-17' }, { date: '2026-12-08' }];
const dates = (list) => list.map(n => n.date);

const withStorage = (storage, run) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, ...storage });
  try {
    run();
  } finally {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  }
};

test('an old account that never opened the news gets every note', () => {
  assert.deepEqual(dates(unseenNotes(notes, null, '2026-09-01T10:00:00Z')), ['2026-12-25', '2026-12-17', '2026-12-08']);
});

test('only notes newer than the last one seen', () => {
  assert.deepEqual(dates(unseenNotes(notes, '2026-12-17', '2026-09-01T10:00:00Z')), ['2026-12-25']);
  assert.deepEqual(unseenNotes(notes, '2026-12-25', '2026-09-01T10:00:00Z'), []);
});

test('a new account gets no notes from before it existed, or from its first day', () => {
  assert.deepEqual(unseenNotes(notes, null, '2026-12-25T08:00:00Z'), []);
  assert.deepEqual(dates(unseenNotes(notes, null, '2026-12-20T08:00:00Z')), ['2026-12-25']);
});

test('closing the news remembers the newest note', () => {
  const saved = {};
  withStorage({ value: { getItem: (k) => saved[k] ?? null, setItem: (k, v) => { saved[k] = v; } } }, () => {
    assert.equal(readSeenDate(), null);
    markNewsSeen(notes);
    assert.equal(saved[NEWS_SEEN_KEY], '2026-12-25');
    assert.equal(readSeenDate(), '2026-12-25');
  });
});

test('blocked storage means nothing is unseen', () => {
  withStorage({ get() { throw new Error('blocked'); } }, () => {
    assert.equal(readSeenDate(), '9999-12-31');
    assert.doesNotThrow(() => markNewsSeen(notes));
  });
});

test('releaseNotes: newest first, one per day, every item in both languages', () => {
  releaseNotes.forEach((note, i) => {
    assert.match(note.date, /^\d{4}-\d{2}-\d{2}$/);
    if (i > 0) assert.ok(note.date < releaseNotes[i - 1].date);
    const items = [...(note.everyone ?? []), ...(note.managers ?? [])];
    assert.ok(items.length > 0);
    for (const item of items) for (const lang of ['en', 'sk']) assert.ok(item[lang].title && item[lang].text);
  });
});
