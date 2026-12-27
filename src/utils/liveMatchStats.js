// What the live cards and the live match window show for an X01 match, from
// the row's live_state (written by the scorer on every visit). Pure, so
// scripts/check-live-match-stats.mjs can exercise it.
import { isLiveStateCurrent } from '../components/match/liveSnapshot.js';
import { isCricketGame } from '../lib/cricket.js';

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const maxOrNull = (values) => (values.length ? Math.max(...values) : null);

const playerStats = (p, startingScore) => {
  const scores = (p.visitScores || []).map(num);
  const checkouts = (p.checkouts || []).map((c) => num(typeof c === 'object' ? c?.checkout : c)).filter((c) => c > 0);
  const totalDarts = num(p.totalDarts);
  const legDarts = num(p.legDarts);
  return {
    average: totalDarts > 0 ? (num(p.totalScore) / totalDarts) * 3 : null,
    legAverage: legDarts > 0 ? ((startingScore - num(p.currentScore)) / legDarts) * 3 : null,
    legDarts,
    hundredPlus: scores.filter((s) => s >= 100).length,
    oneEighties: num(p.oneEighties),
    bestVisit: maxOrNull(scores),
    highestCheckout: maxOrNull(checkouts)
  };
};

// "avg 62.4 · leg 90.0 · 12 darts" for one player; null until they have thrown.
export const liveStatsLine = (stats, t, { withLeg = false } = {}) => {
  if (!stats || stats.average === null) return null;
  const parts = [`${t('liveMatches.avg')} ${stats.average.toFixed(1)}`];
  if (withLeg && stats.legAverage !== null) parts.push(`${t('liveMatches.legAvg')} ${stats.legAverage.toFixed(1)}`);
  parts.push(t('liveMatches.dartsCount', { count: stats.legDarts }));
  return parts.join(' · ');
};

// null when the row is Cricket, its live_state can't be trusted (older app),
// or it is the scorer's thin new-leg snapshot (legs + score only, no totals).
export const liveX01Stats = (row) => {
  if (!row || isCricketGame(row.game_type) || !isLiveStateCurrent(row)) return null;
  const { legScores, visitLog } = row.live_state;
  const sides = [legScores.player1, legScores.player2];
  if (!sides.every((p) => Number.isFinite(p.totalDarts) && Array.isArray(p.legDetails))) return null;
  const startingScore = num(row.starting_score) || 501;
  const currentLeg = num(row.current_leg) || 1;
  // The row's status lags behind the winning visit; the legs don't.
  const isDecided = Math.max(num(row.player1_legs), num(row.player2_legs)) >= (num(row.legs_to_win) || 3);

  const legs = Array.from({ length: currentLeg }, (_, i) => {
    const leg = i + 1;
    const winner = sides.findIndex((p) => (p.legDetails || []).some((d) => d?.leg === leg && d.isWin));
    const visits = [0, 1].map((player) => {
      let left = startingScore;
      return (Array.isArray(visitLog) ? visitLog : [])
        .filter(([l, p]) => l === leg && p === player)
        .map(([, , score]) => {
          left -= num(score);
          return { score: num(score), left };
        });
    });
    return {
      leg,
      winner: winner === -1 ? null : winner,
      winnerDarts: winner === -1 ? null : num(sides[winner].legDetails.find((d) => d?.leg === leg && d.isWin).darts),
      visits
    };
  });

  return { currentLeg, isDecided, players: sides.map((p) => playerStats(p, startingScore)), legs };
};
