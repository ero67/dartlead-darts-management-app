import React, { useState, useEffect, useRef } from 'react';
import { ArrowLeft, Crosshair, Repeat } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import {
  PracticeScreenHeader, PracticeChips, PracticeSummary, PracticeHardestList,
  PracticeSetup, PracticeField, PracticePlay, PracticeBoard, PracticeBoardLabel,
  PracticeBoardValue, PracticeCheckoutHint, PracticeBoardStats, PracticeKeypad, PracticeStrip
} from './PracticeShared';
import { stripWindow } from './practiceView';
import {
  createCheckoutTrainer, applyAttempt, minDartsToFinish, undo, canUndo, computeStats,
  CHECKOUT_RANGES, ATTEMPT_OPTIONS
} from '../../lib/checkoutTrainer';
import { describeSession, describeSetup, formatDuration, pluralSuffix } from '../../lib/practiceGames';
import { usePracticeSession } from '../../hooks/usePracticeSession';
import { useKeepScreenAwake } from '../../hooks/useKeepScreenAwake';
import { hapticTap, hapticBust, hapticLegWon } from '../../lib/haptics';
import { cn } from '@/lib/utils';
import checkoutData from '../../data/checkouts.json';

const GAME = 'checkout';
const FLASH_MS = 800;
const RANGE_KEYS = Object.keys(CHECKOUT_RANGES);
const DEFAULT_SETTINGS = { range: 'low', min: 2, max: 60, oneDartOnly: false, attemptsTarget: 20 };

const rangeToSettings = (range) => ({ range, ...CHECKOUT_RANGES[range], oneDartOnly: Boolean(CHECKOUT_RANGES[range].oneDartOnly) });

const sanitize = (saved) => {
  if (!saved || typeof saved !== 'object') return DEFAULT_SETTINGS;
  const range = RANGE_KEYS.includes(saved.range) ? saved.range : DEFAULT_SETTINGS.range;
  const attemptsTarget = saved.attemptsTarget === null || ATTEMPT_OPTIONS.includes(saved.attemptsTarget)
    ? saved.attemptsTarget : DEFAULT_SETTINGS.attemptsTarget;
  return { ...rangeToSettings(range), attemptsTarget };
};

const KEY = 'flex min-h-14 items-center justify-center gap-2 rounded-lg border bg-card text-base font-semibold transition-colors disabled:pointer-events-none disabled:opacity-40';

// Checkout trainer: throw a visit at the target, then tap how it ended.
export function PracticeCheckout() {
  const { t } = useLanguage();
  const { session, setSession, settings, setSettings, summary, setSummary, start, finish, discard } =
    usePracticeSession(GAME, { defaultSettings: DEFAULT_SETTINGS, sanitize, computeStats });
  const [flash, setFlash] = useState(null); // { type: 'hit' | 'miss' | 'bust', darts }
  const flashTimer = useRef(null);

  useKeepScreenAwake(session !== null && summary === null);
  useEffect(() => () => clearTimeout(flashTimer.current), []);

  const showFlash = (value) => {
    clearTimeout(flashTimer.current);
    setFlash(value);
    flashTimer.current = setTimeout(() => setFlash(null), FLASH_MS);
  };

  const handleStart = () => start((s) => createCheckoutTrainer(s));

  const handleOutcome = ({ state, outcome }) => {
    if (outcome === null) return;
    if (outcome === 'hit') { hapticLegWon(); showFlash({ type: 'hit', darts: state.attempts.at(-1).dartsUsed }); }
    else if (outcome === 'bust') { hapticBust(); showFlash({ type: 'bust' }); }
    else if (outcome === 'miss') { hapticBust(); showFlash({ type: 'miss' }); }
    if (state.finishedAt) finish(state, FLASH_MS);
    else setSession(state);
  };

  const handleAttempt = (outcome, dartsUsed) => {
    if (!session || flash) return;
    hapticTap();
    handleOutcome(applyAttempt(session, outcome, dartsUsed));
  };

  const handleUndo = () => {
    if (!session || flash) return;
    hapticTap();
    setSession(undo(session));
  };

  const handleFinishEarly = () => {
    if (!session) return;
    if (session.attempts.length === 0) { discard(); return; }
    finish({ ...session, finishedAt: Date.now() });
  };

  const outcomeLabel = (a) => (a.hit
    ? t(`practice.checkout.hit${pluralSuffix(a.dartsUsed)}`, { count: a.dartsUsed })
    : a.bust ? t('practice.bust') : t('practice.checkout.miss'));

  if (summary) {
    const s = summary.stats;
    const pct = (v) => (v === null || v === undefined ? t('practice.noStats') : `${v.toFixed(0)}%`);
    return (
      <PracticeSummary
        subtitle={`${t('practice.games.checkout.title')} · ${describeSetup(GAME, summary.settings, t)}`}
        meta={formatDuration(summary.startedAt, summary.finishedAt)}
        cards={[
          [t('practice.checkout.stats.hitRate'), pct(s.hitPercent), `${s.hits}/${s.attempts}`],
          [t('practice.checkout.stats.avgDartsPerHit'), s.avgDartsPerHit ?? t('practice.noStats')],
          [t('practice.checkout.stats.bestStreak'), s.bestStreak],
          [t('practice.stats.darts'), s.totalDarts],
          [t('practice.stats.busts'), s.busts]
        ]}
        extra={
          <PracticeHardestList
            title={t('practice.checkout.stats.hardest')}
            items={s.hardest}
            unitLabel={(item) => t(`practice.checkout.missCount${pluralSuffix(item.misses)}`, { count: item.misses })}
          />
        }
        onPlayAgain={handleStart}
        onChangeSettings={() => setSummary(null)}
      />
    );
  }

  if (!session) {
    const attemptsLabel = settings.attemptsTarget === null
      ? t('practice.setup.unlimited')
      : t(`practice.checkout.attemptCount${pluralSuffix(settings.attemptsTarget)}`, { count: settings.attemptsTarget });
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-4 text-foreground md:p-8">
        <PracticeScreenHeader title={t('practice.games.checkout.title')} description={t('practice.games.checkout.desc')} />
        <PracticeSetup
          title={t('practice.checkout.setup.title')}
          subtitle={t('practice.checkout.setup.subtitle')}
          note={t('practice.checkout.setup.note')}
          recap={describeSession({ game: GAME, settings }, t)}
          onStart={handleStart}
        >
          <PracticeField
            icon={Crosshair}
            label={t('practice.checkout.setup.range')}
            hint={t('practice.checkout.setup.rangeHint')}
            value={describeSetup(GAME, settings, t)}
          >
            <PracticeChips
              options={RANGE_KEYS}
              columns={2}
              value={settings.range}
              onChange={(range) => setSettings(s => ({ ...rangeToSettings(range), attemptsTarget: s.attemptsTarget }))}
              render={(range) => `${t(`practice.checkout.ranges.${range}`)}${range === 'doubles' ? '' : ` ${CHECKOUT_RANGES[range].min}–${CHECKOUT_RANGES[range].max}`}`}
            />
          </PracticeField>

          <PracticeField
            icon={Repeat}
            label={t('practice.checkout.setup.attempts')}
            hint={t('practice.checkout.setup.attemptsHint')}
            value={attemptsLabel}
          >
            <PracticeChips
              options={ATTEMPT_OPTIONS}
              value={settings.attemptsTarget}
              onChange={(attemptsTarget) => setSettings(s => ({ ...s, attemptsTarget }))}
              render={(n) => (n === null ? t('practice.setup.unlimited') : n)}
            />
          </PracticeField>
        </PracticeSetup>
      </div>
    );
  }

  const stats = computeStats(session);
  const { target } = session.current;
  const attemptNumber = session.attempts.length + 1;
  const suggestion = checkoutData[String(target)];
  const lastAttempt = session.attempts.at(-1);
  const attemptText = session.settings.attemptsTarget === null
    ? t('practice.checkout.attempt', { current: attemptNumber })
    : t('practice.checkout.attemptOf', { current: attemptNumber, total: session.settings.attemptsTarget });
  const boardFlash = flash?.type === 'hit'
    ? { tone: 'good', text: t(`practice.checkout.hit${pluralSuffix(flash.darts)}`, { count: flash.darts }) }
    : flash?.type === 'miss'
      ? { tone: 'bad', text: t('practice.checkout.miss') }
      : flash?.type === 'bust' ? { tone: 'bad', text: t('practice.bust') } : null;

  // One dot per attempt (a window of ten when the session is longer).
  const { start: from, end: to } = stripWindow(session.attempts.length, session.settings.attemptsTarget);
  const dots = Array.from({ length: to - from }, (_, k) => {
    const i = from + k;
    const a = session.attempts[i];
    const tone = a ? (a.hit ? 'good' : a.bust ? 'bad' : 'muted') : i === session.attempts.length ? 'current' : 'empty';
    return { label: i + 1, tone, title: a ? `${a.target}: ${outcomeLabel(a)}` : undefined };
  });

  return (
    <PracticePlay
      onFinish={handleFinishEarly}
      title={`${t('practice.games.checkout.title')} · ${attemptText}`}
      subtitle={<>{t('practice.checkout.stats.hitRate')} <b>{stats.hitPercent === null ? t('practice.noStats') : `${stats.hitPercent.toFixed(0)}%`}</b></>}
    >
      <PracticeBoard flash={boardFlash}>
        <div className="flex items-end justify-between gap-3">
          <div className="flex flex-col">
            <PracticeBoardLabel>{t('practice.checkout.target')}</PracticeBoardLabel>
            <PracticeBoardValue>{target}</PracticeBoardValue>
          </div>
          {lastAttempt && (
            <div className="flex flex-col items-end text-right">
              <PracticeBoardLabel className="text-muted-foreground">{t('practice.checkout.lastAttemptLabel')}</PracticeBoardLabel>
              <span className="font-display text-4xl font-bold leading-none text-muted-foreground tabular-nums">{lastAttempt.target}</span>
              <span className={cn('mt-1 text-xs font-semibold', lastAttempt.hit ? 'text-primary' : lastAttempt.bust ? 'text-live' : 'text-muted-foreground')}>
                {outcomeLabel(lastAttempt)}
              </span>
            </div>
          )}
        </div>
        <PracticeCheckoutHint route={suggestion} />
        <PracticeBoardStats
          items={[
            [t('practice.checkout.stats.hits'), `${stats.hits}/${stats.attempts}`, 'text-primary'],
            [t('practice.stats.darts'), stats.totalDarts],
            [t('practice.stats.busts'), stats.busts, stats.busts > 0 && 'text-live']
          ]}
        />
      </PracticeBoard>

      <PracticeStrip round cells={dots} label={attemptText} />

      <PracticeKeypad>
        <div className="flex flex-col gap-2 p-3">
          <span id="checked-out-in" className="text-sm text-muted-foreground">{t('practice.checkout.finishedIn')}</span>
          <div role="group" aria-labelledby="checked-out-in" className="grid grid-cols-3 gap-2">
            {[1, 2, 3].map((n) => (
              <button
                key={n}
                type="button"
                className={cn(KEY, 'border-primary/40 bg-primary/10 text-primary')}
                onClick={() => handleAttempt('hit', n)}
                disabled={flash !== null || n < minDartsToFinish(target)}
              >
                <span className="font-display text-2xl">{n}</span> {t(n === 1 ? 'practice.checkout.inOneDart' : 'match.checkout.dartUnitMany')}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className={KEY} onClick={() => handleAttempt('miss')} disabled={flash !== null}>{t('practice.checkout.miss')}</button>
            <button type="button" className={KEY} onClick={() => handleAttempt('bust')} disabled={flash !== null}>{t('practice.bust')}</button>
          </div>
          <button
            type="button"
            className={cn(KEY, 'min-h-11 border-destructive/30 bg-destructive/10 font-medium text-destructive')}
            onClick={handleUndo}
            disabled={flash !== null || !canUndo(session)}
          >
            <ArrowLeft className="size-5" /> {t('match.undo')}
          </button>
        </div>
      </PracticeKeypad>
    </PracticePlay>
  );
}
