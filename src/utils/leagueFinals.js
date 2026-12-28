// League Finals Night: the league phase table picks who plays the closing
// tournaments (main Finals and B Final); their results decide the podium,
// never the points. See docs/superpowers/specs/2026-10-29-league-finals-night-design.md.

// Closing tournaments a season can have, one of each: tournaments.league_final
// -> translation keys. Only 'main' can ever count in the league table.
export const FINAL_KINDS = {
  main: {
    label: 'leagues.finalsNight', letter: 'leagues.finalsNightLetter', start: 'leagues.startFinalsNight',
    tournamentName: 'leagues.finalsNightName', tagline: 'leagues.finalsNightTagline', results: 'leagues.finalsChampionTitle'
  },
  b: {
    label: 'leagues.bFinal', letter: 'leagues.bFinalLetter', start: 'leagues.startBFinal',
    tournamentName: 'leagues.bFinalName', tagline: 'leagues.bFinalTagline', results: 'leagues.bFinalChampionTitle'
  },
  women: {
    label: 'leagues.womensFinal', letter: 'leagues.womensFinalLetter', start: 'leagues.startWomensFinal',
    tournamentName: 'leagues.womensFinalName', tagline: 'leagues.womensFinalTagline', results: 'leagues.womensFinalChampionTitle'
  }
};

export const isFinalsFormat = (league) => league?.scoringRules?.format === 'finals';

export function finalsQualifierCount(league) {
  const n = parseInt(league?.scoringRules?.finalsQualifiers, 10);
  return Number.isFinite(n) ? Math.min(32, Math.max(2, n)) : 8;
}

const byName = (a, b) => (a.name || '').localeCompare(b.name || '');

// Active members' players: table order first, members without a table row after, by name.
function rankedMembers(leaderboard, members) {
  const active = new Map((members || []).filter((m) => m.isActive && m.player).map((m) => [m.player.id, m.player]));
  const ranked = (leaderboard || []).map((e) => e.player).filter((pl) => pl && active.has(pl.id));
  const rankedIds = new Set(ranked.map((pl) => pl.id));
  return [...ranked, ...[...active.values()].filter((pl) => !rankedIds.has(pl.id)).sort(byName)];
}

export function pickFinalsPlayers(leaderboard, members, count) {
  const onTable = new Set((leaderboard || []).map((e) => e.player?.id));
  return rankedMembers(leaderboard, members).filter((pl) => onTable.has(pl.id)).slice(0, count);
}

// Everyone who is not in the main Finals (or, before it exists, not in the
// top N), plus the main Finals' first-round losers.
export function pickBFinalPlayers(leaderboard, members, count, mainPlayers, losers = []) {
  const main = mainPlayers || pickFinalsPlayers(leaderboard, members, count);
  const mainIds = new Set(main.map((pl) => pl.id));
  const loserIds = new Set(losers.map((pl) => pl.id));
  const base = rankedMembers(leaderboard, members);
  const baseIds = new Set(base.map((pl) => pl.id));
  return [
    ...base.filter((pl) => !mainIds.has(pl.id) || loserIds.has(pl.id)),
    ...losers.filter((pl) => !baseIds.has(pl.id))
  ];
}

// `rounds`: playoff rounds with live results (mergeBracketRounds). Byes and
// unfinished matches have no loser.
export function firstRoundLosers(rounds) {
  return (rounds?.[0]?.matches || [])
    .filter((m) => m.status === 'completed' && m.result?.winner && m.player1 && m.player2)
    .map((m) => (m.result.winner === m.player1.id ? m.player2 : m.player1));
}

export function seedOrderFor(players, leaderboard) {
  const rank = new Map((leaderboard || []).map((e, i) => [e.player?.id, i]));
  const ranked = players.filter((pl) => rank.has(pl.id)).sort((a, b) => rank.get(a.id) - rank.get(b.id));
  const rest = players.filter((pl) => !rank.has(pl.id)).sort(byName);
  return [...ranked, ...rest].map((pl) => pl.id);
}

export function sortBySeedOrder(players, seedOrder) {
  const index = new Map((seedOrder || []).map((id, i) => [id, i]));
  return [...players].sort((a, b) => {
    const ia = index.get(a.id);
    const ib = index.get(b.id);
    if (ia !== undefined && ib !== undefined) return ia - ib;
    if (ia !== undefined) return -1;
    if (ib !== undefined) return 1;
    return byName(a, b);
  });
}

export const seasonChampion = (season) => season?.podium?.[0] ?? season?.standings?.[0];
