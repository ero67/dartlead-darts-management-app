// League table order: points first, then the manager's tiebreakers
// (leagues.scoring_rules.tiebreakers), then name. The database mirrors this
// in league_tiebreak_value (migration 20261213120000_league_tiebreakers).

// Every value is "higher is better"; placements are negated, none ranks last.
const VALUE = {
  appearances: (r) => r.tournamentsPlayed || 0,
  legDifference: (r) => (r.legsWon || 0) - (r.legsLost || 0),
  legsWon: (r) => r.legsWon || 0,
  bestPlacement: (r) => -(r.bestPlacement ?? Infinity),
  avgPlacement: (r) => -(r.avgPlacement ?? Infinity),
};

export const TIEBREAKERS = Object.keys(VALUE);
export const DEFAULT_TIEBREAKERS = ['legDifference', 'legsWon'];

export function leagueTiebreakers(scoringRules) {
  const keys = scoringRules?.tiebreakers;
  if (!Array.isArray(keys)) return DEFAULT_TIEBREAKERS;
  return [...new Set(keys.filter((k) => VALUE[k]))];
}

export function compareLeagueRows(a, b, keys = DEFAULT_TIEBREAKERS) {
  if (b.totalPoints !== a.totalPoints) return (b.totalPoints || 0) - (a.totalPoints || 0);
  for (const key of keys) {
    const va = VALUE[key](a);
    const vb = VALUE[key](b);
    if (va !== vb) return vb > va ? 1 : -1;
  }
  return (a.player?.name || '').localeCompare(b.player?.name || '');
}
