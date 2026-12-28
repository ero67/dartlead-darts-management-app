// Which anonymous counts a device still owes (sent by services/usageService.js).

const COUNTED_KEY = 'dartlead-counted-on';

// countedOn: null, 'new' (a new device not yet counted) or the last counted day 'YYYY-MM-DD'.
export function deviceEvents({ countedOn, hasOldData, today }) {
  if (countedOn === today) return [];
  const events = ['device_day'];
  if (countedOn?.slice(0, 7) !== today.slice(0, 7)) events.push('device_month');
  if (countedOn === 'new' || (countedOn === null && !hasOldData)) events.push('device_new');
  return events;
}

// Returns check(), which never rejects.
export function createDeviceCounter({ getStorage, send, getToday }) {
  // shortcut: the flag is per page, so two tabs opened at once can count a device twice; use navigator.locks if that ever matters.
  let isChecking = false;
  return async () => {
    if (isChecking) return;
    isChecking = true;
    try {
      const storage = getStorage();
      const countedOn = storage.getItem(COUNTED_KEY);
      const today = getToday();
      const events = deviceEvents({ countedOn, hasOldData: storage.getItem('darts-device-id') !== null, today });
      if (!events.length) return;
      // Written before sending: storage that refuses writes would otherwise count every open.
      // '' (an old device, never counted) reads the same as any past day.
      storage.setItem(COUNTED_KEY, events.includes('device_new') ? 'new' : countedOn ?? '');
      if (await send(events)) storage.setItem(COUNTED_KEY, today);
    } catch (error) {
      console.error('Could not count this device:', error);
    } finally {
      isChecking = false;
    }
  };
}

// The smallest of 2, 4, 6, 10, 20, 40, 60, 100, … that holds the value: even, so the middle line is whole.
export function niceMax(value) {
  for (let scale = 1; ; scale *= 10) {
    const step = [2, 4, 6, 10].find((candidate) => candidate * scale >= value);
    if (step) return step * scale;
  }
}

export function shares(versions) {
  const total = versions.reduce((sum, { count }) => sum + count, 0);
  return versions.map(({ version, count }) => ({ version, percent: Math.round((count / total) * 100) }));
}
