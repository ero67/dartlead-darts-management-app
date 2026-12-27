import React, { useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { hapticBust } from '../../lib/haptics';
import { normalizeTurnTotalInput, appendTurnTotalDigit, parseTurnTotal } from '../../lib/turnTotalInput';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

// Digit rows share the height left under the board (1fr rows), so they grow
// as big as the screen allows; a fixed tall minimum would push OK below the
// fold on a portrait tablet with a two-player board. The minimums are only
// the touch floor: 44px on phones, compact when short.
// shadow-xs gives white keys an edge on a white page; the press shrinks the key
// a touch so a tap at the board is felt even where the colour step is small.
const KEY = 'flex min-h-11 md:min-h-12 short:min-h-7 items-center justify-center rounded-lg border bg-card shadow-xs font-display font-semibold transition hover:bg-accent active:bg-accent motion-safe:active:scale-[0.97] disabled:pointer-events-none disabled:opacity-40';
const NUMBER_KEY = cn(KEY, 'text-2xl md:text-4xl roomy:text-5xl short:text-2xl');
// Shorter than a digit row: the digits are tapped on most visits, a quick key on some.
// A neutral surface one step off the digits; green stays for OK, the one key that commits.
// Nine in a row beside the open sidebar leave ~40px each on a 1024px tablet: smaller text there.
const QUICK_KEY = cn(NUMBER_KEY, 'bg-secondary text-secondary-foreground hover:bg-secondary/70 active:bg-secondary/70 roomy:min-h-14 md:landscape:max-xl:text-2xl');

// Visit totals that come up all the time; one tap fills the readout. They get
// their own band above the digits, never beside them: a quick key replaces
// the typed total, so a near-miss on a digit shouldn't land on one.
const QUICK_SCORES = [26, 41, 45, 60, 81, 85, 100, 140, 180];

// 3-dart total entry: big readout, undo, and either an on-screen keypad or a
// text field for keyboards. Presentational; the caller owns the input string.
export function TurnTotalKeypad({
  value,
  onChange,
  onSubmit,
  onUndo,
  canUndo = true,
  useOnScreenKeypad = true,
  showQuickScores = false,
  disabled = false
}) {
  const { t } = useLanguage();
  const isInvalid = value.length > 0 && parseTurnTotal(value) === null;
  const inputRef = useRef(null);
  const [isRefused, setIsRefused] = useState(false);
  const refusedTimer = useRef(null);
  useEffect(() => () => clearTimeout(refusedTimer.current), []);

  // Keyboard entry: the field is disabled while the other side throws (a bot
  // visit, a bust/leg flash) and a disabled input drops focus. Put the caret
  // back the moment it is enabled again, so the next visit can just be typed.
  useEffect(() => {
    if (!useOnScreenKeypad && !disabled) inputRef.current?.focus();
  }, [useOnScreenKeypad, disabled]);

  const append = (digit) => {
    const next = appendTurnTotalDigit(value, digit);
    if (next !== value) return onChange(next);
    if (value === '0') return; // 0 then 0 is still 0: nothing was refused
    // The digit would make an impossible total (18 then 5, 17 then 9): flash
    // the total red and buzz so the tap isn't silently swallowed.
    hapticBust();
    clearTimeout(refusedTimer.current);
    setIsRefused(true);
    refusedTimer.current = setTimeout(() => setIsRefused(false), 400);
  };
  const backspace = () => onChange(value.slice(0, -1));
  const clear = () => onChange('');
  const submit = () => {
    if (disabled || isInvalid) return;
    onSubmit(parseTurnTotal(value));
  };

  const okButton = (
    <Button
      className={cn(
        'col-span-3 h-14 w-full flex-col gap-0 text-xl md:text-2xl roomy:h-16 roomy:text-3xl short:h-10 short:text-lg',
        // Short landscape: OK becomes a 4th column beside the digits (like a
        // numpad Enter), so the digit rows share the height 4 ways, not 5.
        useOnScreenKeypad && 'short:landscape:col-span-1 short:landscape:col-start-4 short:landscape:row-span-4 short:landscape:row-start-1 short:landscape:h-auto'
      )}
      onClick={submit}
      disabled={disabled || isInvalid}
      type="button"
    >
      <span>{t('match.ok')}</span>
      {!value && <span className="text-xs font-normal">{t('match.okZero')}</span>}
    </Button>
  );

  const clearButton = (
    <button className={cn(KEY, 'font-sans text-base font-medium text-muted-foreground md:text-xl')} onClick={clear} type="button" disabled={disabled || !value}>
      {t('match.clear')}
    </button>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 p-2 text-foreground">
      <div className="flex flex-col gap-1 rounded-lg border bg-card px-4 py-3 md:py-2 roomy:py-3 short:py-1">
        {/* Undo shares the number's row so the panel costs two lines of
            height, not three; the keys below need every pixel on a phone. */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 flex-col">
            <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{t('match.turnTotalLabel')}</span>
            {/* The total is what the scorer checks before OK: always a clear
                step above the key numbers (24/36/48px) at every size. */}
            {/* Read out as it changes, so a screen-reader user hears the
                total build up and a quick key replace it. */}
            <div aria-live="polite" aria-atomic="true" className={cn('font-display text-5xl font-semibold tabular-nums transition-colors md:text-6xl roomy:text-7xl short:text-3xl', (isInvalid || isRefused) && 'text-destructive', !value && 'text-muted-foreground')}>
              {value || '0'}
            </div>
          </div>
          {/* Undo lives up here, away from OK: it used to sit right
              under the big green button and got hit by mistake. */}
          <Button
            variant="ghost"
            size="sm"
            className="-mr-2 text-muted-foreground"
            onClick={onUndo}
            disabled={disabled || !canUndo}
            type="button"
            title={t('match.undoLastVisit')}
          >
            <RotateCcw />
            {t('match.undoLastVisit')}
          </Button>
        </div>
        {/* The how-to line only where there is room to spare (portrait
            tablet, keyboard entry); OK's "no score (0)" covers the rest. */}
        {/* A refused digit leaves the total unchanged, so the readout says
            nothing; this tells a screen-reader user why. */}
        <span className="sr-only" aria-live="assertive">{isRefused ? t('match.turnTotalInvalid') : ''}</span>
        <div aria-live="polite" className={cn('text-xs', isInvalid ? 'text-sm font-medium text-destructive' : cn('text-muted-foreground short:hidden', useOnScreenKeypad && 'hidden roomy:block'))}>
          {isInvalid
            ? t('match.turnTotalInvalid')
            : (useOnScreenKeypad ? t('match.turnTotalKeypadHint') : t('match.turnTotalTypeHint'))}
        </div>
      </div>
      {useOnScreenKeypad && showQuickScores && (
        // Nine keys as 5 + 4, the second row sharing the full width (no empty
        // cell); a landscape tablet has width to spare and no height: one row.
        <div className="grid shrink-0 grid-cols-20 gap-1 short:hidden md:landscape:grid-cols-9">
          {QUICK_SCORES.map((n, i) => (
            <button key={n} className={cn(QUICK_KEY, i < 5 ? 'col-span-4' : 'col-span-5', 'md:landscape:col-span-1')} onClick={() => onChange(String(n))} type="button" disabled={disabled}>
              {n}
            </button>
          ))}
        </div>
      )}
      {useOnScreenKeypad ? (
        // Four digit rows share the height; OK's row is only as tall as OK.
        <div className="grid min-h-0 flex-1 grid-cols-3 grid-rows-[repeat(4,1fr)_auto] gap-1 short:landscape:grid-cols-4">
          {[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => (
            <button key={n} className={NUMBER_KEY} onClick={() => append(n)} type="button" disabled={disabled}>
              {n}
            </button>
          ))}
          {clearButton}
          <button className={NUMBER_KEY} onClick={() => append(0)} type="button" disabled={disabled}>0</button>
          <button className={cn(NUMBER_KEY, 'text-muted-foreground')} onClick={backspace} type="button" disabled={disabled || !value} title={t('match.backspace')} aria-label={t('match.backspace')}>
            ⌫
          </button>
          {okButton}
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <Input
            ref={inputRef}
            autoFocus
            className="h-12 text-center text-2xl font-semibold tabular-nums md:text-2xl"
            aria-invalid={isInvalid || undefined}
            value={value}
            onChange={(e) => onChange(normalizeTurnTotalInput(e.target.value))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                submit();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                clear();
              }
            }}
            inputMode="numeric"
            pattern="[0-9]*"
            placeholder="0–180"
            disabled={disabled}
          />
          {okButton}
          {clearButton}
        </div>
      )}
    </div>
  );
}
