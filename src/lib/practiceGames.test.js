// Run with: node --test src/lib/practiceGames.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { settleNumber, starterOptions, sanitizeStarter, resolveStarter } from './practiceGames.js';

test('a typed number moves to the nearest allowed one', () => {
  const settle = (text) => settleNumber(text, { min: 2, max: 1001 });
  assert.equal(settle('1001'), 1001);
  assert.equal(settle('1'), 2);
  assert.equal(settle('0'), 2);
  assert.equal(settle('5000'), 1001);
  assert.equal(settle('-7'), 2);
  assert.equal(settle(''), null);
  assert.equal(settle('abc'), null);
});

test('a bot cannot throw for the bull', () => {
  assert.deepEqual(starterOptions('bot'), ['random', 0, 1]);
  assert.deepEqual(starterOptions('human'), ['bullup', 0, 1]);
  assert.equal(sanitizeStarter('bullup', 'bot'), 'random');
  assert.equal(sanitizeStarter('random', 'human'), 'bullup');
  assert.equal(sanitizeStarter(1, 'bot'), 1);
  assert.equal(sanitizeStarter(0, 'human'), 0);
  assert.equal(sanitizeStarter(undefined, 'bot'), 'random');
});

test('random is drawn when the match starts', () => {
  assert.equal(resolveStarter('random', () => 0.9), 1);
  assert.equal(resolveStarter('random', () => 0.1), 0);
  assert.equal(resolveStarter('bullup'), 'bullup');
  assert.equal(resolveStarter(0), 0);
});
