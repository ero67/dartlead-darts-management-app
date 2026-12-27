// What a crash report contains (sent by services/crashReportService.js).

// Bad hall WiFi, browser quirks and browser extensions: nothing we can fix.
const NOISE = /failed to fetch|load failed|networkerror|network error|abort|timed out|ResizeObserver loop|^Script error/i;

// Addresses can carry sign-in tokens after ? or #, messages can carry an e-mail.
// Ids are blanked so the same crash in two matches counts as one.
const scrub = (text) => text
  .replace(/(https?:\/\/[^\s?#]+)[?#][^\s)]*/g, '$1')
  .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '<email>')
  .replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi, '<id>');

const messageOf = (error) => {
  const message = typeof error === 'string' ? error : error?.message;
  if (!message) return 'Unknown error';
  return error instanceof Error ? `${error.name}: ${message}` : String(message);
};

// kind: 'render' (the error screen was shown), 'error' or 'promise'.
export const isWorthReporting = (error, kind) =>
  kind === 'render' || !(NOISE.test(messageOf(error)) || /-extension:\/\//.test(error?.stack || ''));

export const buildCrashReport = (error, { kind = 'error', componentStack }) => ({
  kind,
  message: scrub(messageOf(error)),
  stack: scrub(String(error?.stack || '')),
  componentStack: scrub(componentStack || '')
});
