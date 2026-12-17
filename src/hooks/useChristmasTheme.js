import { useEffect, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { themeService } from '../services/themeService';

// One request per page load and per user, shared by every decoration spot (same
// pattern as useActivePartner): an admin who signs in gets the "admins only" preview.
const cache = new Map();
const listeners = new Set();
const NONE = { isOn: false, snow: false };

const load = (key) => {
  if (!cache.has(key)) cache.set(key, themeService.getChristmas());
  return cache.get(key);
};

// After the admin changes the setting: forget every answer and reload mounted spots.
export function refreshChristmasTheme() {
  cache.clear();
  listeners.forEach((notify) => notify());
}

function useChristmasSettings() {
  const { user } = useAuth();
  const key = user?.id ?? 'anon';
  const [state, setState] = useState({ key: null, settings: NONE });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const notify = () => setVersion((v) => v + 1);
    listeners.add(notify);
    return () => listeners.delete(notify);
  }, []);

  useEffect(() => {
    let cancelled = false;
    load(key).then((settings) => {
      if (!cancelled) setState({ key, settings });
    });
    return () => { cancelled = true; };
  }, [key, version]);

  // Never show the previous user's answer while the new one loads.
  return state.key === key ? state.settings : NONE;
}

// True when this user should see the Christmas decorations (false while loading or on error).
export function useChristmasTheme() {
  return useChristmasSettings().isOn;
}

// True when the falling snow is on too (the admin can turn it off separately).
export function useChristmasSnow() {
  const { isOn, snow } = useChristmasSettings();
  return isOn && snow;
}
