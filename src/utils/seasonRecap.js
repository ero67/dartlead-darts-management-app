// The past season page: rounds, winners and the points race of an ended season.
// The frozen table (league_seasons.standings) is the truth; rounds stay
// editable after the season, so they only say how the points came together.

// Completed rounds of a season, oldest first. Normal rounds are numbered like
// on the league's Tournaments tab; the Finals and the B Final are not.
export function seasonRounds(tournaments, seasonId) {
  let number = 0;
  return (tournaments || [])
    .filter((tour) => tour.season_id === seasonId && tour.status === 'completed')
    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
    .map((tour) => ({
      id: tour.id,
      name: tour.name,
      date: tour.startsAt || tour.created_at,
      kind: tour.league_final || 'round',
      number: tour.league_final ? null : ++number
    }));
}

// tournament id -> id of the player who won it
export const roundWinners = (results) =>
  new Map(results.filter((r) => r.placement === 1).map((r) => [r.tournament_id, r.player_id]));

export function roundsWon(rounds, results) {
  const winners = roundWinners(results);
  const won = new Map();
  rounds.filter((r) => r.kind === 'round' && winners.has(r.id)).forEach((r) => {
    const playerId = winners.get(r.id);
    won.set(playerId, (won.get(playerId) || 0) + 1);
  });
  return won;
}

// Total points of the table's top players after each round. Bonus points have
// no date and old rounds can be edited, so when the rounds do not add up to the
// frozen table, one last 'final' step takes every line to its official total.
export function buildPointsRace({ standings, rounds, results, top = 5 }) {
  const steps = rounds.filter((r) => r.kind === 'round'
    || (r.kind === 'main' && results.some((res) => res.tournament_id === r.id && res.points_awarded)));
  const players = (standings || []).slice(0, top);
  if (steps.length < 2 || !players.length) return null;

  const awarded = new Map(results.map((r) => [`${r.tournament_id}:${r.player_id}`, r.points_awarded || 0]));
  const series = players.map((row) => {
    let total = 0;
    return {
      player: { id: row.player_id, name: row.name },
      values: steps.map((step) => (total += awarded.get(`${step.id}:${row.player_id}`) || 0))
    };
  });
  const needsFinalStep = players.some((row, i) => series[i].values.at(-1) !== row.points);
  if (needsFinalStep) {
    steps.push({ id: 'final', kind: 'final' });
    series.forEach((s, i) => s.values.push(players[i].points));
  }
  return { steps, series };
}

// Round axis values covering zero and every value (a penalty can go below zero).
export function raceTicks(values) {
  const lo = Math.min(0, ...values);
  const hi = Math.max(0, ...values);
  const rough = Math.max(1, (hi - lo) / 4);
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((n) => n * magnitude).find((n) => n >= rough);
  const first = Math.floor(lo / step);
  const last = Math.max(first + 1, Math.ceil(hi / step));
  return Array.from({ length: last - first + 1 }, (_, i) => (first + i) * step);
}

// Moves label positions apart to at least `gap`, inside 0..max, keeping their order.
export function spreadLabels(positions, gap, max) {
  const order = positions.map((_, i) => i).sort((a, b) => positions[a] - positions[b]);
  const out = [...positions];
  order.forEach((i, k) => { if (k) out[i] = Math.max(out[i], out[order[k - 1]] + gap); });
  let limit = max;
  [...order].reverse().forEach((i) => { out[i] = Math.min(out[i], limit); limit = out[i] - gap; });
  return out;
}
