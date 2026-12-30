// What the organizer dashboard shows, from data the app already has. Pure,
// tested by dashboard.test.js.
import { isCricketGame } from '../lib/cricket.js';
import { latestFirst, upcomingFirst, upcomingRounds } from './roundSchedule.js';
import { x01Leaderboards } from './tournamentStats.js';
import { isTournamentRunning } from './tournamentStatus.js';

const MIN_FOR_TREND = 3; // fewer finished tournaments say nothing about wins or attendance

const isDone = (tournament) => tournament.status === 'completed';
const isRunning = (tournament) => isTournamentRunning(tournament.status);

// What is going on in a league, for its button.
export function leagueActivity(league, tournaments, now = Date.now()) {
  const rounds = tournaments.filter((tour) => tour.leagueId === league.id);
  const running = rounds.filter(isRunning);
  if (running.length > 0) {
    return { kind: 'live', count: running.reduce((sum, tour) => sum + (tour.inProgressMatches ?? 0), 0) };
  }
  const next = upcomingRounds(rounds, now)[0];
  if (next) return { kind: 'next', at: next.startsAt };
  const last = latestFirst(rounds.filter(isDone))[0];
  return last ? { kind: 'last', at: last.startsAt || last.createdAt } : { kind: 'none' };
}

// The league to open on: playing now, else the soonest next round, else the last played.
export function initialLeagueId(leagues, tournaments, now = Date.now()) {
  const order = { live: 0, next: 1, last: 2, none: 3 };
  const ranked = leagues.map((league) => ({ id: league.id, ...leagueActivity(league, tournaments, now) }));
  ranked.sort((a, b) => order[a.kind] - order[b.kind]
    || (a.kind === 'live' ? b.count - a.count : 0)
    || (a.kind === 'next' ? new Date(a.at) - new Date(b.at) : 0)
    || (a.kind === 'last' ? new Date(b.at) - new Date(a.at) : 0));
  return ranked[0]?.id ?? null;
}

// An empty league must not hide the tournaments of someone who plays outside it.
export const hasLeagueView = (leagues, tournaments, myTournaments) => leagues.length > 0
  && (myTournaments.length === 0 || leagues.some((league) => tournaments.some((tour) => tour.leagueId === league.id)));

// The current season (null) once it has been played, until then the last ended one.
// `rounds` are database rows (season_id); `seasons` ended ones, newest first.
export function shownSeason(rounds, seasons) {
  const hasPlayed = rounds.some((tour) => !tour.season_id && (isDone(tour) || isRunning(tour)));
  return hasPlayed ? null : seasons[0] ?? null;
}

// Running tournaments for the live cards, the ones with matches on boards first.
// At most three (a finals night), so forgotten old ones cannot flood the page.
export const tonight = (tournaments) => tournaments.filter(isRunning)
  .sort((a, b) => (b.inProgressMatches ?? 0) - (a.inProgressMatches ?? 0) || new Date(b.updatedAt) - new Date(a.updatedAt))
  .slice(0, 3);

export const sortForDashboard = (tournaments, now = Date.now()) => [
  ...tournaments.filter(isRunning),
  ...upcomingFirst(tournaments.filter((tour) => !isRunning(tour) && !isDone(tour)), now),
  ...latestFirst(tournaments.filter(isDone)),
];

// shortcut: counts by name, because the list knows only the winner's name; two
// spellings are two people. Use winner_id when that starts to matter.
export function mostWins(tournaments, limit = 5) {
  const wins = new Map();
  tournaments.filter((tour) => isDone(tour) && tour.winnerName)
    .forEach((tour) => wins.set(tour.winnerName, (wins.get(tour.winnerName) || 0) + 1));
  return [...wins].map(([name, count]) => ({ name, wins: count }))
    .sort((a, b) => b.wins - a.wins || a.name.localeCompare(b.name))
    .slice(0, limit);
}

// Players per round, oldest first; null when there are too few to compare.
export function attendance(rounds, countById) {
  const bars = rounds.map((round) => ({ ...round, count: countById.get(round.id) || 0 })).filter((bar) => bar.count > 0);
  if (bars.length < MIN_FOR_TREND) return null;
  return { bars, average: Math.round(bars.reduce((sum, bar) => sum + bar.count, 0) / bars.length) };
}

// The records strip for one tournament. Cricket has no checkouts, averages or 180s.
export function tournamentRecords(tournament) {
  const matches = [...(tournament.groups || []).flatMap((group) => group.matches || []), ...(tournament.playoffMatches || [])]
    .filter(isDone);
  if (isCricketGame(tournament.gameType)) return { checkout: null, average: null, oneEighties: null, matches: matches.length };
  const { bestCheckouts, bestAverages, highScores } = x01Leaderboards(matches, { limit: Infinity });
  const total180s = highScores.reduce((sum, entry) => sum + entry.bands[180], 0);
  return {
    checkout: bestCheckouts[0] ? { value: bestCheckouts[0].checkouts[0], player: bestCheckouts[0].player } : null,
    average: bestAverages[0] ? { value: bestAverages[0].average, player: bestAverages[0].player } : null,
    oneEighties: total180s > 0 ? { value: total180s, player: highScores[0].player, own: highScores[0].bands[180] } : null,
    matches: matches.length,
  };
}

// The same strip for a league season (leagueService.getLeagueStatistics).
export function seasonRecords(stats, matches) {
  const [checkout] = stats.bestCheckouts;
  const [average] = stats.bestMatchAverages;
  const [most180s] = stats.most180s;
  return {
    checkout: checkout ? { value: checkout.highest, player: checkout.player, detail: checkout.tournamentName } : null,
    average: average ? { value: average.average, player: average.player, detail: average.tournamentName } : null,
    oneEighties: most180s ? { value: stats.total180s, player: most180s.player, own: most180s.count } : null,
    matches,
  };
}
