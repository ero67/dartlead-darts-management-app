// Around the Clock: hit 1 to 20 in order, then bull. Input is hit / miss per
// dart. The timer runs from the first dart; a gap between two darts counts for at
// most a minute, so putting the phone away does not spoil the time.

const UNDO_LIMIT = 400;
export const MAX_GAP_MS = 60_000;
export const ATC_MODES = ['singles', 'doubles', 'trebles'];

const buildTargets = (includeBull) => {
  const t = Array.from({ length: 20 }, (_, i) => i + 1);
  if (includeBull) t.push(25);
  return t;
};

export const createAroundTheClock = ({ mode = 'singles', includeBull = true } = {}) => ({
  settings: { mode: ATC_MODES.includes(mode) ? mode : 'singles', includeBull: mode === 'trebles' ? false : includeBull },
  targets: buildTargets(mode === 'trebles' ? false : includeBull),
  targetIndex: 0,
  dartsPerTarget: [],       // darts thrown at each completed target
  currentDarts: 0,          // darts thrown at the current target so far
  startedAt: Date.now(),
  firstDartAt: null,
  lastDartAt: null,
  elapsedMs: 0,             // up to the last dart
  finishedAt: null,
  undoStack: []
});

const withoutStack = (state) => {
  // eslint-disable-next-line no-unused-vars
  const { undoStack, ...rest } = state;
  return rest;
};
const pushUndo = (state) => {
  const stack = [...state.undoStack, withoutStack(state)];
  return stack.length > UNDO_LIMIT ? stack.slice(-UNDO_LIMIT) : stack;
};

export const currentTarget = (state) => state.targets[state.targetIndex] ?? null;
export const isComplete = (state) => state.targetIndex >= state.targets.length;

// Time on the clock at `now`. A game saved before lastDartAt existed counts
// everything since its first dart: too slow after a break, never too fast.
const elapsedAt = (state, now) => {
  if (!state.firstDartAt) return 0;
  if (!state.lastDartAt) return now - state.firstDartAt;
  return state.elapsedMs + Math.min(MAX_GAP_MS, Math.max(0, now - state.lastDartAt));
};

// hit: true / false. Returns { state, outcome: 'hit' | 'miss' | 'finished' | null }.
export const applyThrow = (state, hit, now = Date.now()) => {
  if (isComplete(state) || state.finishedAt) return { state, outcome: null };
  const base = { ...state, firstDartAt: state.firstDartAt ?? now, lastDartAt: now, elapsedMs: elapsedAt(state, now), undoStack: pushUndo(state) };
  if (!hit) return { state: { ...base, currentDarts: state.currentDarts + 1 }, outcome: 'miss' };
  const dartsPerTarget = [...state.dartsPerTarget, state.currentDarts + 1];
  const targetIndex = state.targetIndex + 1;
  const finished = targetIndex >= state.targets.length;
  return {
    state: { ...base, dartsPerTarget, targetIndex, currentDarts: 0, finishedAt: finished ? now : null },
    outcome: finished ? 'finished' : 'hit'
  };
};

export const canUndo = (state) => state.undoStack.length > 0;
export const undo = (state) => {
  if (!canUndo(state)) return state;
  const previous = state.undoStack[state.undoStack.length - 1];
  return { ...previous, undoStack: state.undoStack.slice(0, -1) };
};

const round1 = (n) => Math.round(n * 10) / 10;

export const computeStats = (state, now = Date.now()) => {
  const totalDarts = state.dartsPerTarget.reduce((sum, d) => sum + d, 0) + state.currentDarts;
  const completed = state.dartsPerTarget.length;
  const hardest = state.dartsPerTarget
    .map((darts, i) => ({ target: state.targets[i], darts }))
    .sort((a, b) => b.darts - a.darts)
    .slice(0, 3);
  const firstDartHits = state.dartsPerTarget.filter(d => d === 1).length;
  // Ending by hand adds nothing after the last dart.
  const elapsed = state.finishedAt && state.lastDartAt ? state.elapsedMs : elapsedAt(state, state.finishedAt ?? now);
  const seconds = Math.round(elapsed / 1000);
  return {
    totalDarts,
    targetsCompleted: completed,
    targetsTotal: state.targets.length,
    avgDartsPerTarget: completed ? round1(totalDarts / completed) : null,
    firstDartHits,
    hardest,
    seconds
  };
};
