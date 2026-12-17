import { supabase } from '../lib/supabase.js';

const SETTINGS_COLUMNS = 'christmas_audience, christmas_snow';
const NONE = { isOn: false, snow: false };

export const themeService = {
  // Whether to decorate for the caller, and whether snow falls. Never throws: an error
  // (or a database without the function yet) just means no decorations.
  async getChristmas() {
    try {
      // Plain array (like get_active_partner): .single() would 406 on an empty table.
      const { data, error } = await supabase.rpc('get_christmas_settings');
      if (error) throw error;
      const row = data?.[0];
      return row ? { isOn: row.is_on === true, snow: row.snow === true } : NONE;
    } catch (error) {
      console.error('Error loading the Christmas theme setting:', error);
      return NONE;
    }
  },

  // Admins only (RLS); these throw on failure.
  async getSettings() {
    const { data, error } = await supabase.from('theme_settings').select(SETTINGS_COLUMNS).single();
    if (error) throw error;
    return data;
  },

  async updateSettings(changes) {
    const { data, error } = await supabase
      .from('theme_settings')
      .update({ ...changes, updated_at: new Date().toISOString() })
      .eq('id', true)
      .select(SETTINGS_COLUMNS)
      .single();
    if (error) throw error;
    return data;
  },
};
