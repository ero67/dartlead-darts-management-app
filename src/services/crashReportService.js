import { Capacitor } from '@capacitor/core';
import { supabase } from '../lib/supabase';
import { buildCrashReport, isWorthReporting } from '../utils/crashReport';

// A crash in a loop must not flood the database.
const MAX_PER_PAGE_LOAD = 5;
const sent = new Set();

export const crashReportService = {
  // Never throws: reporting a crash must not cause another one.
  // shortcut: a crash while offline is lost, queue it in localStorage if those turn out to matter
  async report(error, { kind, componentStack } = {}) {
    if (import.meta.env.DEV) return;
    try {
      if (!isWorthReporting(error, kind)) return;
      const report = buildCrashReport(error, { kind, componentStack });
      const key = report.message + report.stack;
      if (sent.has(key) || sent.size >= MAX_PER_PAGE_LOAD) return;
      sent.add(key);
      await supabase.rpc('report_crash', {
        p_report: {
          ...report,
          path: window.location.pathname,
          appVersion: `${__APP_VERSION__} (${__BUILD_SHA__})`,
          platform: Capacitor.getPlatform(),
          userAgent: navigator.userAgent
        }
      });
    } catch (reportError) {
      console.error('Could not send the crash report:', reportError);
    }
  },

  // Errors outside React's error screen: event handlers, timers, forgotten promises.
  listen() {
    window.addEventListener('error', (event) => {
      crashReportService.report(event.error ?? { message: event.message }, { kind: 'error' });
    });
    window.addEventListener('unhandledrejection', (event) => {
      crashReportService.report(event.reason, { kind: 'promise' });
    });
  },

  // Admins only (RLS); these throw on failure.
  async getReports() {
    const { data, error } = await supabase.from('crash_reports').select('*').order('last_seen', { ascending: false });
    if (error) throw error;
    return data;
  },

  async deleteReport(id) {
    const { error } = await supabase.from('crash_reports').delete().eq('id', id);
    if (error) throw error;
  }
};
