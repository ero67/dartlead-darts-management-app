// Checkout trainer: random finishes, one visit (three darts) per attempt.
// Pure state machine: the player reports how each attempt ended.

import { isFinishable, isOneDartOut } from './x01Engine.js';

const UNDO_LIMIT = 300;

export const CHECKOUT_RANGES = {
  doubles: { min: 2, max: 50, oneDartOnly: true },
  low: { min: 2, max: 60 },
  mid: { min: 61, max: 100 },
  high: { min: 101, max: 170 },
  all: { min: 2, max: 170 }
};
export const ATTEMPT_OPTIONS = [10, 20, 50, null];

// What one dart can score.
const DART_SCORES = [...new Set([25, 50, ...Array.from({ length: 20 }, (_, i) => [i + 1, (i + 1) * 2, (i + 1) * 3]).flat()])];

// Fewest darts a target can be finished in, null when it cannot be in three.
export const minDartsToFinish = (n) => {
  if (isOneDartOut(n)) return 1;
  if (DART_SCORES.some((score) => isOneDartOut(n - score))) return 2;
  return isFinishable(n) ? 3 : null;
};

export const finishableTargets = ({ min, max, oneDartOnly = false }) => {
  const out = [];
  for (let n = Math.max(2, min); n <= Math.min(170, max); n++) {
    if (oneDartOnly ? isOneDartOut(n) : isFinishable(n)) out.push(n);
  }
  return out;
};

// Never repeats the previous target; a degenerate rng must not loop forever.
const pickTarget = (settings, previous, rng = Math.random) => {
  const pool = finishableTargets(settings);
  if (pool.length === 0) return 40;
  if (pool.length === 1) return pool[0];
  let idx = Math.min(pool.length - 1, Math.floor(rng() * pool.length));
  if (pool[idx] === previous) idx = (idx + 1) % pool.length;
  return pool[idx];
};

export const createCheckoutTrainer = ({ min = 2, max = 170, oneDartOnly = false, attemptsTarget = 20 } = {}, rng) => {
  const settings = { min, max, oneDartOnly, attemptsTarget };
  return {
    settings,
    attempts: [],
    current: { target: pickTarget(settings, null, rng) },
    startedAt: Date.now(),
    finishedAt: null,
    undoStack: []
  };
};

const withoutStack = (state) => {
  // eslint-disable-next-line no-unused-vars
  const { undoStack, ...rest } = state;
  return rest;
};
const pushUndo = (state) => {
  const stack = [...state.undoStack, withoutStack(state)];
  return stack.length > UNDO_LIMIT ? stack.slice(-UNDO_LIMIT) : stack;
};

// Records how the attempt ended ('hit' | 'miss' | 'bust') and draws the next
// target. A miss or a bust is a full visit; a hit in fewer darts than the
// target needs is refused. Returns { state, outcome }, outcome null if refused.
export const applyAttempt = (state, outcome, dartsUsed = 3, rng) => {
  const { target } = state.current;
  const isHit = outcome === 'hit';
  if (state.finishedAt || !['hit', 'miss', 'bust'].includes(outcome)) return { state, outcome: null };
  if (isHit && (![1, 2, 3].includes(dartsUsed) || dartsUsed < minDartsToFinish(target))) return { state, outcome: null };

  const attempts = [...state.attempts, { target, hit: isHit, bust: outcome === 'bust', dartsUsed: isHit ? dartsUsed : 3 }];
  const complete = state.settings.attemptsTarget !== null && attempts.length >= state.settings.attemptsTarget;
  return {
    state: {
      ...state,
      attempts,
      current: { target: pickTarget(state.settings, target, rng) },
      finishedAt: complete ? Date.now() : null,
      undoStack: pushUndo(state)
    },
    outcome
  };
};

export const canUndo = (state) => state.undoStack.length > 0;
export const undo = (state) => {
  if (!canUndo(state)) return state;
  const previous = state.undoStack[state.undoStack.length - 1];
  return { ...previous, undoStack: state.undoStack.slice(0, -1) };
};

export const isSessionComplete = (state) =>
  state.settings.attemptsTarget !== null && state.attempts.length >= state.settings.attemptsTarget;

const round1 = (n) => Math.round(n * 10) / 10;

export const computeStats = (state) => {
  const { attempts } = state;
  const hits = attempts.filter(a => a.hit).length;
  const totalDarts = attempts.reduce((sum, a) => sum + a.dartsUsed, 0);
  let streak = 0, bestStreak = 0;
  for (const a of attempts) { streak = a.hit ? streak + 1 : 0; if (streak > bestStreak) bestStreak = streak; }
  const missesByTarget = {};
  for (const a of attempts) if (!a.hit) missesByTarget[a.target] = (missesByTarget[a.target] || 0) + 1;
  // One miss says nothing: most targets come up once in a session.
  const hardest = Object.entries(missesByTarget).filter(([, misses]) => misses >= 2).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([target, misses]) => ({ target: Number(target), misses }));
  const dartsOnHits = attempts.filter(a => a.hit).reduce((sum, a) => sum + a.dartsUsed, 0);
  return {
    attempts: attempts.length,
    hits,
    hitPercent: attempts.length ? round1((hits / attempts.length) * 100) : null,
    avgDartsPerHit: hits ? round1(dartsOnHits / hits) : null,
    bestStreak,
    totalDarts,
    busts: attempts.filter(a => a.bust).length,
    hardest
  };
};
