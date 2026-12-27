import { useState, useEffect, useRef } from 'react';
import {
  loadActiveSession, saveActiveSession, clearActiveSession, appendHistory,
  newSessionId, loadGameSettings, saveGameSettings
} from '../lib/practiceStorage';
import { hapticMatchWon } from '../lib/haptics';
import { confirmDialog } from '../lib/confirmDialog';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { practiceService } from '../services/practiceService';

// Setup → play → summary lifecycle shared by the practice games: restores an
// unfinished session of this game, persists every change, remembers the last
// settings and writes the history entry when the session ends. `buildEntry`
// (optional) returns the entry's { settings, stats } for games that do not
// store the state's settings as they are (matches).
export function usePracticeSession(game, { defaultSettings, sanitize, computeStats, buildEntry }) {
  const { user, accountId } = useAuth();
  const { t } = useLanguage();
  const [session, setSession] = useState(() => {
    const active = loadActiveSession();
    return active?.game === game ? active.state : null;
  });
  // The saved setup, not the running session's: a session does not carry
  // everything the setup screen needs (range name, opponent, random starter).
  const [settings, setSettings] = useState(() => sanitize(loadGameSettings(game) || defaultSettings));
  const [summary, setSummary] = useState(null);
  const pendingEntry = useRef(null); // already in the history, summary not shown yet
  const summaryTimer = useRef(null);

  // A finished session is in the history; saving it again would offer it as "in progress".
  useEffect(() => {
    if (session && !session.finishedAt) saveActiveSession(game, session);
  }, [game, session]);

  useEffect(() => () => clearTimeout(summaryTimer.current), []);

  // Resolves to false when the player keeps the other game they had in progress.
  const start = async (create) => {
    const active = loadActiveSession();
    if (active && active.game !== game) {
      const message = t('practice.replaceActive', { game: t(`practice.games.${active.game}.title`) });
      if (!(await confirmDialog(message, { confirmLabel: t('practice.replaceConfirm'), destructive: true }))) return false;
    }
    saveGameSettings(game, settings);
    setSummary(null);
    setSession(create(settings));
    return true;
  };

  const showSummary = () => {
    clearTimeout(summaryTimer.current);
    const entry = pendingEntry.current;
    pendingEntry.current = null;
    hapticMatchWon();
    setSummary(entry);
    setSession(null);
  };

  // The result is saved at once; `summaryDelay` (ms) only lets the last "leg
  // won" message land before the summary replaces the board. Ending the session
  // by hand during that moment shows the summary, it does not save it twice.
  const finish = (state, summaryDelay = 0) => {
    if (pendingEntry.current) {
      showSummary();
      return;
    }
    const entry = {
      id: newSessionId(),
      game,
      ...(buildEntry ? buildEntry(state) : { settings: state.settings, stats: computeStats(state) }),
      startedAt: state.startedAt,
      finishedAt: state.finishedAt || Date.now(),
      owner: accountId
    };
    appendHistory(entry);
    clearActiveSession();
    // Best effort: a failed upload stays pending and goes up on the next sync.
    if (user?.id) practiceService.uploadSession(user.id, entry).catch(() => {});
    pendingEntry.current = entry;
    if (summaryDelay > 0) {
      setSession(state);
      summaryTimer.current = setTimeout(showSummary, summaryDelay);
    } else {
      showSummary();
    }
  };

  const discard = () => {
    clearActiveSession();
    setSession(null);
  };

  return { session, setSession, settings, setSettings, summary, setSummary, start, finish, discard };
}
