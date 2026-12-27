// Practice sessions on this device: the session in progress (so a crash or an
// accidental back gesture never loses a leg) and a capped history of finished
// ones. Each finished session remembers its account (`owner`), so people
// sharing a device see only their own; practiceService mirrors the history to
// the account.

const ACTIVE_KEY = 'dartlead-practice-active';
const HISTORY_KEY = 'dartlead-practice-history';
const HISTORY_LIMIT = 1000;
// Every undo step is a copy of the whole game: saving them all fills the
// browser's storage in a long match and saving then silently stops.
export const SAVED_UNDO_STEPS = 10;

const read = (key) => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

const write = (key, value) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or unavailable — practice still works, it just won't survive a reload.
  }
};

export const loadActiveSession = () => {
  const saved = read(ACTIVE_KEY);
  if (!saved || typeof saved !== 'object' || !saved.game || !saved.state) return null;
  return saved;
};

export const saveActiveSession = (game, state) => write(ACTIVE_KEY, {
  game,
  state: { ...state, undoStack: (state.undoStack || []).slice(-SAVED_UNDO_STEPS) },
  savedAt: Date.now()
});

export const clearActiveSession = () => write(ACTIVE_KEY, null);

const readHistory = () => {
  const saved = read(HISTORY_KEY);
  return Array.isArray(saved) ? saved : [];
};

// What this person may see. Signed in: their own sessions and those without an
// account (they join it on the next sync). Signed out: only sessions that were
// never in an account; an uploaded one without an owner is from before owners
// were stored.
const isVisible = (userId) => (e) => (userId ? !e.owner || e.owner === userId : !e.owner && !e.synced);

// The account of the login stored on this device, undefined when signed out.
// Opened without a signal after the login expired, the app has no user, but the
// login is still stored: the sessions on the device are this account's.
export const storedAccountId = (authStorageKey) => read(authStorageKey)?.user?.id;

export const loadHistory = (userId) => readHistory().filter(isVisible(userId));

// `entry` = { id, game, settings, stats, startedAt, finishedAt, owner? }
export const appendHistory = (entry) => {
  const all = readHistory().filter(e => e.id !== entry.id);
  const isMine = isVisible(entry.owner);
  write(HISTORY_KEY, [
    ...[entry, ...all.filter(isMine)].slice(0, HISTORY_LIMIT),
    ...all.filter(e => !isMine(e))
  ]);
};

// Union of this person's local history and the sessions pulled from their
// account, newest first, deduplicated by id (the local copy wins). An uploaded
// session the account no longer has was deleted on another device, or is
// someone else's from before owners were stored: it goes, if it is among
// `removableIds` (what the download would have contained, see pullAll). Other
// accounts' sessions stay as they are.
export const mergeHistory = (userId, remoteEntries, removableIds) => {
  const all = readHistory();
  const isMine = isVisible(userId);
  const byId = new Map((remoteEntries || []).map(e => [e.id, { ...e, synced: true, owner: userId }]));
  for (const e of all.filter(isMine)) {
    if (byId.has(e.id)) byId.set(e.id, { ...e, synced: true, owner: userId });
    else if (!removableIds.has(e.id)) byId.set(e.id, e);
  }
  const merged = [...byId.values()].sort((a, b) => (b.finishedAt || 0) - (a.finishedAt || 0)).slice(0, HISTORY_LIMIT);
  write(HISTORY_KEY, [...merged, ...all.filter(e => !isMine(e))]);
  return merged;
};

export const markSynced = (ids, userId) => {
  const set = new Set(ids);
  write(HISTORY_KEY, readHistory().map(e => (set.has(e.id) ? { ...e, synced: true, owner: userId } : e)));
};

export const syncedIds = (userId) => new Set(loadHistory(userId).filter(e => e.synced).map(e => e.id));

export const countPendingSync = (userId) => loadHistory(userId).filter(e => !e.synced).length;

export const removeHistoryEntry = (id, userId) => {
  const isMine = isVisible(userId);
  write(HISTORY_KEY, readHistory().filter(e => e.id !== id || !isMine(e)));
  return loadHistory(userId);
};

export const clearHistory = (userId) => {
  const isMine = isVisible(userId);
  write(HISTORY_KEY, readHistory().filter(e => !isMine(e)));
};

// The account is gone: drop everything that was in it, keep what never was.
export const removeAccountHistory = (userId) =>
  write(HISTORY_KEY, readHistory().filter(e => (e.owner ? e.owner !== userId : !e.synced)));

export const newSessionId = () =>
  (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

// Last-used settings per game, so "play again" and the setup form start from
// what the player chose last time.
const settingsKey = (game) => `dartlead-practice-settings-${game}`;
export const loadGameSettings = (game) => read(settingsKey(game));
export const saveGameSettings = (game, settings) => write(settingsKey(game), settings);
