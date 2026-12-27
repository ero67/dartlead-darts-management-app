// Run with: node --test src/utils/standings.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { winPercent } from './standings.js';

test('win percent: rounded share of what was played, a dash before any play', () => {
  assert.equal(winPercent(61, 38), '62%');
  assert.equal(winPercent(3, 0), '100%');
  assert.equal(winPercent(0, 4), '0%');
  assert.equal(winPercent(0, 0), '-');
  assert.equal(winPercent(undefined, undefined), '-');
});
