import test from 'node:test';
import assert from 'node:assert/strict';
import { matchesSearch } from './searchText.js';

test('search ignores Slovak accents and case in both directions', () => {
  assert.ok(matchesSearch('Ľubomír Šťastný', 'lubomir stastny'));
  assert.ok(matchesSearch('Peter Dienes', 'DIENEŠ'));
  assert.ok(matchesSearch('áäčďéíĺľňóôŕšťúýž', 'aacdeillnoorstuyz'));
});

test('search matches part of the text, not just anything', () => {
  assert.ok(matchesSearch('Paňovská liga', ' ovska '));
  assert.ok(!matchesSearch('Paňovská liga', 'kosice'));
});

test('an empty query matches everything, a missing name matches nothing typed', () => {
  assert.ok(matchesSearch('Anna', '  '));
  assert.ok(matchesSearch(undefined, ''));
  assert.ok(!matchesSearch(undefined, 'a'));
});
