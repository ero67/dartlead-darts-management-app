// Run with: node --test src/lib/turnTotalInput.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { appendTurnTotalDigit, parseTurnTotal } from './turnTotalInput.js';

// Every score one dart can make: a miss, singles, doubles, trebles, 25 and 50.
const ONE_DART = new Set([0, 25, 50]);
for (let n = 1; n <= 20; n++) [n, 2 * n, 3 * n].forEach((s) => ONE_DART.add(s));
const POSSIBLE = new Set();
for (const a of ONE_DART) for (const b of ONE_DART) for (const c of ONE_DART) POSSIBLE.add(a + b + c);

test('parseTurnTotal accepts exactly the totals three darts can score', () => {
  for (let n = 0; n <= 180; n++) {
    assert.equal(parseTurnTotal(String(n)), POSSIBLE.has(n) ? n : null, `total ${n}`);
  }
  assert.equal(parseTurnTotal('181'), null);
  assert.equal(parseTurnTotal(''), 0);
});

test('appendTurnTotalDigit refuses a digit that makes an impossible total', () => {
  assert.equal(appendTurnTotalDigit('17', 9), '17'); // 179
  assert.equal(appendTurnTotalDigit('16', 3), '16'); // 163
  assert.equal(appendTurnTotalDigit('18', 1), '18'); // 181
  assert.equal(appendTurnTotalDigit('180', 0), '180'); // a fourth digit
  assert.equal(appendTurnTotalDigit('17', 7), '177');
  assert.equal(appendTurnTotalDigit('0', 0), '0');
  assert.equal(appendTurnTotalDigit('0', 5), '5');
});
