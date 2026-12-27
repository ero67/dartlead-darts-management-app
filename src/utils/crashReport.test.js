import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildCrashReport, isWorthReporting } from './crashReport.js';

test('a report carries no address parameters, e-mails or changing ids', () => {
  const error = new Error('Match 11111111-2222-3333-4444-555555555555 of jana@example.com failed at https://x.supabase.co/rest/v1/a?token=secret#b');
  const report = buildCrashReport(error, { kind: 'render', componentStack: '\n    at MatchCard' });
  assert.equal(report.message, 'Error: Match <id> of <email> failed at https://x.supabase.co/rest/v1/a');
  assert.ok(!report.stack.includes('secret') && !report.stack.includes('jana@'));
  assert.equal(report.kind, 'render');
  assert.match(report.componentStack, /MatchCard/);
});

test('Firefox stack lines are not mistaken for e-mails', () => {
  const report = buildCrashReport({ message: 'x', stack: 'render@https://dartlead.app/assets/index.js:1:2' }, { kind: 'error' });
  assert.equal(report.stack, 'render@https://dartlead.app/assets/index.js:1:2');
});

test('anything can be thrown', () => {
  assert.equal(buildCrashReport('plain text', {}).message, 'plain text');
  assert.equal(buildCrashReport(undefined, {}).message, 'Unknown error');
  assert.equal(buildCrashReport({ message: 'row is gone', details: 'private' }, {}).message, 'row is gone');
});

test('a dropped connection is not a crash, unless it broke the screen', () => {
  const offline = new TypeError('Failed to fetch');
  assert.equal(isWorthReporting(offline, 'promise'), false);
  assert.equal(isWorthReporting(offline, 'render'), true);
  assert.equal(isWorthReporting(new DOMException('signal timed out', 'TimeoutError'), 'promise'), false);
  assert.equal(isWorthReporting({ message: 'Script error.' }, 'error'), false);
  assert.equal(isWorthReporting({ message: 'x', stack: 'at chrome-extension://abc/a.js:1:1' }, 'error'), false);
  assert.equal(isWorthReporting(new TypeError("Cannot read properties of undefined (reading 'id')"), 'promise'), true);
});
