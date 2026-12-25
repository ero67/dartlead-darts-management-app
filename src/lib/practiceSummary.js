// Personal bests and totals across finished practice sessions. Runs on the
// merged local + cloud history in the client, so anonymous and signed-in
// players get the same numbers from the same code.
//
// The assistant repeats these rules for its answers (assistant/src/assistant/
// stats.py, _practice_summary): change both together.

const MIN_X01_SCORE = 301;        // shorter starts are finishing practice, their averages do not compare
const MIN_X01_DARTS = 30;         // a "best average" from a few darts is noise (unless they won a leg)
const MIN_CHECKOUT_ATTEMPTS = 10; // same for hit rates
const MIN_CRICKET_DARTS = 9;      // and for MPR
const DAY_MS = 24 * 60 * 60 * 1000;

const better = (current, candidate, pick) =>
  candidate === null || candidate === undefined ? current : (current === null ? candidate : pick(current, candidate));
const max = (a, b) => Math.max(a, b);
const min = (a, b) => Math.min(a, b);

// The setup a session was played with; only sessions with the same one are
// compared. null = this session has no comparable setup.
export const sessionSetup = ({ game, settings }) => {
  const s = settings || {};
  if (game === 'x01') return s.startingScore >= MIN_X01_SCORE ? String(s.startingScore) : null;
  if (game === 'checkout') return s.oneDartOnly ? 'doubles' : `${s.min}-${s.max}`;
  if (game === 'aroundTheClock') return `${s.mode}${s.includeBull ? '+bull' : ''}`;
  return '';
};

// Whether a session is long enough for its averages and rates to count.
const isCounted = ({ game, stats }) => {
  const s = stats || {};
  if (game === 'x01') return (s.legs || 0) >= 1 || (s.totalDarts || 0) >= MIN_X01_DARTS;
  if (game === 'checkout') return (s.attempts || 0) >= MIN_CHECKOUT_ATTEMPTS;
  if (game === 'aroundTheClock') return Boolean(s.targetsCompleted) && s.targetsCompleted === s.targetsTotal;
  return true;
};

// The counted sessions of the setup played most (the newest one on a tie) and
// that setup's settings.
const mostPlayed = (entries, game) => {
  const groups = new Map();
  for (const entry of entries) {
    if (entry.game !== game || !isCounted(entry)) continue;
    const setup = sessionSetup(entry);
    if (setup === null) continue;
    const group = groups.get(setup) || { sessions: [], newest: entry };
    group.sessions.push(entry);
    if ((entry.finishedAt || 0) > (group.newest.finishedAt || 0)) group.newest = entry;
    groups.set(setup, group);
  }
  const [top] = [...groups.values()].sort((a, b) =>
    b.sessions.length - a.sessions.length || (b.newest.finishedAt || 0) - (a.newest.finishedAt || 0));
  return top ? { sessions: top.sessions, setup: top.newest.settings } : { sessions: [], setup: null };
};

export const computePracticeSummary = (entries, now = Date.now()) => {
  const all = entries || [];
  const x01 = mostPlayed(all, 'x01');
  const checkout = mostPlayed(all, 'checkout');
  const aroundTheClock = mostPlayed(all, 'aroundTheClock');
  const summary = {
    sessions: 0,
    totalDarts: 0,
    last30Days: 0,
    x01: { sessions: 0, setup: x01.setup, bestAverage: null, bestAverageAt: null, bestFirstNine: null, bestLegDarts: null, oneEighties: 0, highestCheckout: null },
    checkout: { sessions: 0, setup: checkout.setup, bestHitPercent: null, bestStreak: null },
    oneTwentyOne: { sessions: 0, highestSuccess: null, bestStreak: null },
    aroundTheClock: { sessions: 0, setup: aroundTheClock.setup, fewestDarts: null, fastestSeconds: null },
    cricket: { sessions: 0, bestMpr: null, bestVisit: null, strongestBot: null }
  };

  for (const { stats, finishedAt } of x01.sessions) {
    const g = summary.x01;
    if (stats.average > (g.bestAverage ?? 0)) {
      g.bestAverage = stats.average;
      g.bestAverageAt = finishedAt;
    }
    g.bestFirstNine = better(g.bestFirstNine, stats.firstNineAverage, max);
    if (stats.bestLegDarts) g.bestLegDarts = better(g.bestLegDarts, stats.bestLegDarts, min);
  }
  for (const { stats } of checkout.sessions) {
    summary.checkout.bestHitPercent = better(summary.checkout.bestHitPercent, stats.hitPercent, max);
    summary.checkout.bestStreak = better(summary.checkout.bestStreak, stats.bestStreak, max);
  }
  for (const { stats } of aroundTheClock.sessions) {
    summary.aroundTheClock.fewestDarts = better(summary.aroundTheClock.fewestDarts, stats.totalDarts, min);
    summary.aroundTheClock.fastestSeconds = better(summary.aroundTheClock.fastestSeconds, stats.seconds, min);
  }

  // What compares whatever the setup was.
  for (const entry of all) {
    const s = entry.stats || {};
    summary.sessions += 1;
    summary.totalDarts += s.totalDarts || 0;
    if (entry.finishedAt && now - entry.finishedAt <= 30 * DAY_MS) summary.last30Days += 1;
    const g = summary[entry.game];
    if (!g) continue;
    g.sessions += 1;
    if (entry.game === 'x01') {
      g.oneEighties += s.oneEighties || 0;
      if (s.highestCheckout) g.highestCheckout = better(g.highestCheckout, s.highestCheckout, max);
    } else if (entry.game === 'oneTwentyOne') {
      g.highestSuccess = better(g.highestSuccess, s.highestSuccess, max);
      g.bestStreak = better(g.bestStreak, s.bestStreak, max);
    } else if (entry.game === 'cricket') {
      const opponent = entry.settings?.opponent;
      if ((s.totalDarts || 0) >= MIN_CRICKET_DARTS) g.bestMpr = better(g.bestMpr, s.mpr, max);
      g.bestVisit = better(g.bestVisit, s.bestVisit, max);
      if (s.won === true && opponent?.kind === 'bot') g.strongestBot = better(g.strongestBot, opponent.level, max);
    }
  }
  return summary;
};
