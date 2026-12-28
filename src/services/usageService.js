import { Capacitor } from '@capacitor/core';
import { supabase } from '../lib/supabase';
import { createDeviceCounter } from '../utils/usage';

// Anonymous daily totals: nothing that identifies the user or the device is stored.
// Never throws: counting must not break a screen.
const send = async (events) => {
  if (import.meta.env.DEV) return false;
  try {
    const { error } = await supabase.rpc('track_usage', {
      p_events: events,
      p_platform: Capacitor.getPlatform(),
      p_version: __APP_VERSION__
    });
    return !error;
  } catch (sendError) {
    console.error('Could not send the usage count:', sendError);
    return false;
  }
};

// The same day track_usage counts under; sv-SE writes YYYY-MM-DD.
const bratislavaDate = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Bratislava' });

const checkDevice = createDeviceCounter({ getStorage: () => window.localStorage, send, getToday: bratislavaDate });

export const usageService = {
  listen() {
    checkDevice();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') checkDevice();
    });
    window.addEventListener('online', () => checkDevice());
  },

  track(event) {
    send([event]);
  },

  // Admins only; throws on failure.
  async getStats(days) {
    const { data, error } = await supabase.rpc('get_usage_stats', { p_days: days });
    if (error) throw error;
    return data;
  }
};
