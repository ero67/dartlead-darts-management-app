import { useEffect, useRef, useState } from 'react';
import { matchService } from '../services/tournamentService';
import { boardNumberOf } from '../utils/tvStage';

const POLL_MS = 15000;

// Matches on a board right now in the given tournaments, by board. `onChange` runs
// when a match appears or ends, so the caller can refresh its match counts.
// shortcut: polls while the page is visible; use realtime like the TV if 15 s feels slow.
export function useLiveBoards(tournamentIds, onChange) {
  const [boards, setBoards] = useState(null); // null until the first answer
  const idsKey = tournamentIds.join(',');
  const onChangeRef = useRef(onChange);
  useEffect(() => { onChangeRef.current = onChange; });

  useEffect(() => {
    setBoards(null);
    if (!idsKey) return undefined;
    let isStale = false;
    let shownKey = null;
    const load = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const lists = await Promise.all(idsKey.split(',').map(tournamentId => matchService.getLiveMatches({ tournamentId })));
        if (isStale) return;
        const live = lists.flat().filter(m => m.status !== 'completed')
          .sort((a, b) => (boardNumberOf(a) || 999) - (boardNumberOf(b) || 999));
        setBoards(live);
        const key = live.map(m => m.id).sort().join(',');
        if (shownKey !== null && key !== shownKey) onChangeRef.current?.();
        shownKey = key;
      } catch {
        // Logged by the service; the last boards stay until the next try.
      }
    };
    load();
    const poll = setInterval(load, POLL_MS);
    document.addEventListener('visibilitychange', load);
    return () => {
      isStale = true;
      clearInterval(poll);
      document.removeEventListener('visibilitychange', load);
    };
  }, [idsKey]);

  return boards;
}
