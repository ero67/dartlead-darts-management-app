import { supabase } from '../lib/supabase.js';

const SETTINGS_COLUMNS = 'christmas_audience';

export const themeService = {
  // Whether to decorate for the caller. Never throws: an error (or a database
  // without the function yet) just means no decorations.
  async isChristmasOn() {
    try {
      const { data, error } = await supabase.rpc('get_christmas_theme');
      if (error) throw error;
      return data === true;
    } catch (error) {
      console.error('Error loading the Christmas theme setting:', error);
      return false;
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
