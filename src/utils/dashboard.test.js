import test from 'node:test';
import assert from 'node:assert/strict';
import { attendance, hasLeagueView, initialLeagueId, leagueActivity, mostWins, shownSeason, sortForDashboard, tonight, tournamentRecords } from './dashboard.js';

const now = Date.parse('2026-12-30T12:00:00Z');
const day = 24 * 60 * 60 * 1000;
const at = (days) => new Date(now + days * day).toISOString();
const round = (id, leagueId, status, days, extra = {}) =>
  ({ id, leagueId, status, startsAt: at(days), createdAt: at(days), ...extra });
const ids = (list) => list.map((x) => x.id).join(',');

test('league activity: live, then the next round, then the last one', () => {
  const league = { id: 'a' };
  const last = round('r1', 'a', 'completed', -7);
  const next = round('r3', 'a', 'open_for_registration', 5);
  const live = round('r2', 'a', 'started', 0, { inProgressMatches: 3 });
  assert.deepEqual(leagueActivity(league, [last, next, live], now), { kind: 'live', count: 3 });
  assert.deepEqual(leagueActivity(league, [last, next], now), { kind: 'next', at: next.startsAt });
  assert.deepEqual(leagueActivity(league, [last], now), { kind: 'last', at: last.startsAt });
  assert.deepEqual(leagueActivity(league, [], now), { kind: 'none' });
  // Started, but nobody is on a board yet: still tonight's league.
  assert.deepEqual(leagueActivity(league, [{ ...live, inProgressMatches: 0 }], now), { kind: 'live', count: 0 });
  // Rounds of other leagues say nothing about this one.
  assert.deepEqual(leagueActivity(league, [{ ...live, leagueId: 'b' }], now), { kind: 'none' });
});

test('opens on the league playing now, else the soonest round, else the last played', () => {
  const leagues = [{ id: 'none' }, { id: 'old' }, { id: 'recent' }, { id: 'late' }, { id: 'soon' }, { id: 'live' }];
  const rounds = [
    round('1', 'old', 'completed', -90), round('2', 'recent', 'completed', -3),
    round('3', 'late', 'open_for_registration', 20), round('4', 'soon', 'open_for_registration', 2),
    round('5', 'live', 'started', 0, { inProgressMatches: 1 }),
  ];
  const pick = (count) => initialLeagueId(leagues.slice(0, count), rounds, now);
  assert.equal(pick(6), 'live');
  assert.equal(pick(5), 'soon');
  assert.equal(pick(4), 'late');
  assert.equal(pick(3), 'recent');
  assert.equal(pick(1), 'none');
  assert.equal(initialLeagueId([], rounds, now), null);
});

test('league view unless the only thing the manager has played is outside their leagues', () => {
  const standalone = round('s', null, 'completed', -3);
  assert.equal(hasLeagueView([], [standalone], [standalone]), false);
  assert.equal(hasLeagueView([{ id: 'a' }], [standalone], [standalone]), false);
  assert.equal(hasLeagueView([{ id: 'a' }], [], []), true);
  assert.equal(hasLeagueView([{ id: 'a' }], [standalone, round('r', 'a', 'completed', -1)], [standalone]), true);
});

test('shows the last ended season until the new one has been played', () => {
  const seasons = [{ id: 's2' }, { id: 's1' }];
  const old = { id: 'x', season_id: 's2', status: 'completed' };
  assert.equal(shownSeason([old], seasons).id, 's2');
  assert.equal(shownSeason([old, { id: 'y', season_id: null, status: 'open_for_registration' }], seasons).id, 's2');
  assert.equal(shownSeason([old, { id: 'y', season_id: null, status: 'started' }], seasons), null);
  assert.equal(shownSeason([old, { id: 'y', season_id: null, status: 'completed' }], seasons), null);
  assert.equal(shownSeason([], []), null);
});

test('my tournaments: running, planned, open without a date, then finished', () => {
  const list = [
    round('done-old', null, 'completed', -9), round('done-new', null, 'completed', -2),
    round('open', null, 'open_for_registration', 0, { startsAt: null }),
    round('later', null, 'open_for_registration', 9), round('soon', null, 'open_for_registration', 1),
    round('running', null, 'started', 0),
  ];
  assert.equal(ids(sortForDashboard(list, now)), 'running,soon,later,open,done-new,done-old');
});

test('tonight: boards in play first, then the latest touched, three at most', () => {
  const running = (id, inProgressMatches, updated) => round(id, null, 'started', 0, { inProgressMatches, updatedAt: at(updated) });
  const list = [running('forgotten', 0, -200), running('idle', 0, -1), running('busy', 4, -2), round('done', null, 'completed', 0), running('older', 0, -3)];
  assert.equal(ids(tonight(list)), 'busy,idle,older');
});

test('most wins counts finished tournaments, ties by name', () => {
  const won = (winnerName, status = 'completed') => ({ winnerName, status });
  const list = [won('Peter'), won('Jana'), won('Martin'), won('Jana'), won(null), won('Zoe', 'started')];
  assert.deepEqual(mostWins(list, 2), [{ name: 'Jana', wins: 2 }, { name: 'Martin', wins: 1 }]);
});

test('attendance: average and nothing from too few rounds', () => {
  const rounds = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }];
  const counts = new Map([['a', 10], ['b', 13], ['c', 15]]);
  const result = attendance(rounds, counts);
  assert.deepEqual(result.bars.map((b) => b.count), [10, 13, 15]);
  assert.equal(result.average, 13);
  assert.equal(attendance(rounds.slice(0, 2), counts), null);
  // A round whose player count is unknown is left out rather than drawn as zero.
  assert.equal(attendance(rounds, new Map([['a', 10], ['b', 13]])), null);
});

test('tournament records: best checkout, average, 180s with their owner', () => {
  const p = (id) => ({ id, name: id });
  const side = (average, checkout, oneEighties) => ({ average, checkouts: checkout ? [{ checkout, leg: 1 }] : [], oneEighties, totalDarts: 60 });
  const match = (id, a, b) => ({ id, status: 'completed', player1: p('ann'), player2: p('bob'), result: { winner: 'ann', player1Stats: a, player2Stats: b } });
  const tournament = {
    groups: [{ matches: [match('1', side(50, 80, 1), side(58.4, 121, 0))] }],
    playoffMatches: [match('2', side(55, 0, 2), side(40, 0, 1)), { id: '3', status: 'pending' }],
  };
  assert.deepEqual(tournamentRecords(tournament), {
    checkout: { value: 121, player: p('bob') },
    average: { value: 58.4, player: p('bob') },
    oneEighties: { value: 4, player: p('ann'), own: 3 },
    matches: 3 - 1,
  });
  // Cricket has none of these numbers, only matches.
  const cricket = tournamentRecords({ ...tournament, gameType: 'cricket' });
  assert.deepEqual([cricket.checkout, cricket.average, cricket.oneEighties, cricket.matches], [null, null, null, 2]);
});
