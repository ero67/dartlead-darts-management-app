// Input rules for the 3-dart-total entry field, shared by the match screen and
// practice mode. Kept apart from the keypad component so Fast Refresh keeps
// working (component files must export only components).

// Normalise typed digits: digits only, max three characters, no leading zeros.
// Never auto-corrects out-of-range values — the caller blocks submit and shows
// a warning instead.
export const normalizeTurnTotalInput = (value) => {
  const digitsOnly = String(value).replace(/\D/g, '').slice(0, 3);
  if (digitsOnly === '') return '';
  return digitsOnly.replace(/^0+(?=\d)/, '');
};

// Totals in 0–180 that no three darts can score (every combination of
// singles, doubles, trebles, 25 and 50 checked).
const IMPOSSIBLE_TOTALS = new Set([163, 166, 169, 172, 173, 175, 176, 178, 179]);

// A digit that would make an impossible total is dropped: three digits is the
// most a total has, so 17 → 179 can never become valid by typing more.
export const appendTurnTotalDigit = (prev, digit) => {
  const next = `${prev}${digit}`;
  if (next.length > 3) return prev;
  const normalized = next.replace(/^0+(?=\d)/, '');
  if (parseTurnTotal(normalized) === null) return prev;
  return normalized;
};

// Empty input counts as 0: a bust or three misses is entered with a bare OK.
export const parseTurnTotal = (input) => {
  if (!input) return 0;
  const n = Number.parseInt(input, 10);
  if (!Number.isFinite(n) || !Number.isInteger(n)) return null;
  if (n < 0 || n > 180 || IMPOSSIBLE_TOTALS.has(n)) return null;
  return n;
};
