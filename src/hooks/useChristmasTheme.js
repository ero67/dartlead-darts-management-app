import { useEffect, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { themeService } from '../services/themeService';

// One request per page load and per user, shared by every decoration spot (same
// pattern as useActivePartner): an admin who signs in gets the "admins only" preview.
const cache = new Map();
const listeners = new Set();

const load = (key) => {
  if (!cache.has(key)) cache.set(key, themeService.isChristmasOn());
  return cache.get(key);
};

// After the admin changes the setting: forget every answer and reload mounted spots.
export function refreshChristmasTheme() {
  cache.clear();
  listeners.forEach((notify) => notify());
}

// True when this user should see the Christmas decorations (false while loading or on error).
export function useChristmasTheme() {
  const { user } = useAuth();
  const key = user?.id ?? 'anon';
  const [state, setState] = useState({ key: null, isOn: false });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const notify = () => setVersion((v) => v + 1);
    listeners.add(notify);
    return () => listeners.delete(notify);
  }, []);

  useEffect(() => {
    let cancelled = false;
    load(key).then((isOn) => {
      if (!cancelled) setState({ key, isOn });
    });
    return () => { cancelled = true; };
  }, [key, version]);

  // Never show the previous user's answer while the new one loads.
  return state.key === key && state.isOn;
}
