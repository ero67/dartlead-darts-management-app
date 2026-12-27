import React, { useState, useEffect, useRef } from 'react';
import { Keyboard, Repeat, Target, TrendingDown } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { DartKeypad } from '../scoring/DartKeypad';
import { TurnTotalKeypad } from '../scoring/TurnTotalKeypad';
import { CheckoutDialog } from '../scoring/CheckoutDialog';
import {
  PracticeScreenHeader, PracticeChips, PracticeNumberInput, PracticeSummary, PracticeSetup, PracticeField, PracticeOptionCards,
  PracticePlay, PracticeBoard, PracticeBoardLabel, PracticeBoardValue, PracticeCheckoutHint, PracticeKeypad,
  PracticeStrip
} from './PracticeShared';
import { stripWindow } from './practiceView';
import { cn } from '@/lib/utils';
import { dartFromInput, liveRemaining, displayLabel, canUndo as x01CanUndo } from '../../lib/x01Engine';
import {
  createOneTwentyOne, applyDart, applyVisitTotal, undo, canUndo, computeStats, visitsLeft, clampTarget,
  ROUND_OPTIONS, MIN_TARGET, MAX_TARGET
} from '../../lib/oneTwentyOne';
import { describeSession, formatDuration, pluralSuffix, settleNumber } from '../../lib/practiceGames';
import { usePracticeSession } from '../../hooks/usePracticeSession';
import { useKeepScreenAwake } from '../../hooks/useKeepScreenAwake';
import { useOnScreenKeypad } from '../../hooks/useOnScreenKeypad';
import { hapticTap, hapticBust, hapticLegWon } from '../../lib/haptics';
import checkoutData from '../../data/checkouts.json';

const GAME = 'oneTwentyOne';
const FLASH_MS = 900;
const START_OPTIONS = [121, 130, 140, 150];
const VISITS = 3;
const DEFAULT_SETTINGS = { startTarget: 121, roundsTarget: 10, scoringMode: 'dart', onFail: 'down' };

// The nearest target that can be played; null for something that is no number.
const settleTarget = (text) => {
  const n = settleNumber(text, { min: MIN_TARGET, max: MAX_TARGET });
  return n === null ? null : clampTarget(n);
};

const sanitize = (saved) => {
  if (!saved || typeof saved !== 'object') return DEFAULT_SETTINGS;
  const startTarget = settleTarget(saved.startTarget) ?? DEFAULT_SETTINGS.startTarget;
  const roundsTarget = saved.roundsTarget === null || ROUND_OPTIONS.includes(saved.roundsTarget)
    ? saved.roundsTarget : DEFAULT_SETTINGS.roundsTarget;
  return {
    startTarget,
    roundsTarget,
    scoringMode: saved.scoringMode === 'turnTotal' ? 'turnTotal' : 'dart',
    onFail: saved.onFail === 'stay' ? 'stay' : 'down'
  };
};

// The nine darts of the round as three groups of pips (one pip per visit in
// 3-dart-total mode): thrown darts show their label, slots lost to a bust or
// a checkout show a dash, the next dart is outlined.
const dartPips = (round, scoringMode) => {
  const perVisit = scoringMode === 'dart' ? 3 : 1;
  const done = round.current.visits.map(v => {
    const labels = v.dartsList.map(d => displayLabel(d.label));
    while (labels.length < perVisit) labels.push('–');
    return labels.map(label => ({ label, tone: label === '–' ? 'empty' : 'muted' }));
  });
  const live = round.current.visit.darts.map(d => ({ label: displayLabel(d.label), tone: 'muted' }));
  const groups = [...done];
  if (groups.length < VISITS) groups.push(live);
  while (groups.length < VISITS) groups.push([]);
  let isNextMarked = false;
  return groups.map(group => Array.from({ length: perVisit }, (_, k) => {
    if (group[k]) return group[k];
    const tone = isNextMarked ? 'empty' : 'current';
    isNextMarked = true;
    return { label: '', tone };
  }));
};

export function PracticeOneTwentyOne() {
  const { t } = useLanguage();
  const isOnScreenKeypad = useOnScreenKeypad();
  const { session, setSession, settings, setSettings, summary, setSummary, start, finish, discard } =
    usePracticeSession(GAME, { defaultSettings: DEFAULT_SETTINGS, sanitize, computeStats });
  const [inputMode, setInputMode] = useState('single');
  const [turnTotalInput, setTurnTotalInput] = useState('');
  const [pendingCheckout, setPendingCheckout] = useState(null);
  const [flash, setFlash] = useState(null); // { type: 'success' | 'fail' | 'bust', target }
  const flashTimer = useRef(null);

  useKeepScreenAwake(session !== null && summary === null);
  useEffect(() => () => clearTimeout(flashTimer.current), []);

  const showFlash = (value) => {
    clearTimeout(flashTimer.current);
    setFlash(value);
    flashTimer.current = setTimeout(() => setFlash(null), FLASH_MS);
  };

  const handleStart = () => start((s) => createOneTwentyOne(s));

  const handleOutcome = ({ state, outcome }) => {
    if (outcome === null) return;
    if (outcome === 'success') { hapticLegWon(); showFlash({ type: 'success', target: state.target }); }
    else if (outcome === 'fail') { hapticBust(); showFlash({ type: 'fail', target: state.target }); }
    else if (outcome === 'bust') { hapticBust(); showFlash({ type: 'bust' }); }
    if (state.finishedAt) finish(state, FLASH_MS);
    else setSession(state);
  };

  const handleDart = (number) => {
    if (!session || flash) return;
    const dart = dartFromInput(number, inputMode);
    if (!dart) return;
    hapticTap();
    setInputMode('single');
    handleOutcome(applyDart(session, dart));
  };

  const handleTurnTotal = (total) => {
    if (!session || flash) return;
    hapticTap();
    // Reaching zero: ask how many darts, and whether it was a double.
    if (liveRemaining(session.round) === total) {
      setPendingCheckout({ total, dartsUsed: 3, finishedOnDouble: true });
      return;
    }
    setTurnTotalInput('');
    handleOutcome(applyVisitTotal(session, total));
  };

  const handleConfirmCheckout = ({ total, dartsUsed, finishedOnDouble }) => {
    setPendingCheckout(null);
    setTurnTotalInput('');
    handleOutcome(applyVisitTotal(session, total, { dartsUsed, finishedOnDouble }));
  };

  const handleUndo = () => {
    if (!session || flash) return;
    hapticTap();
    setSession(undo(session));
  };

  const handleFinishEarly = () => {
    if (!session) return;
    if (session.rounds.length === 0) { discard(); return; }
    finish({ ...session, finishedAt: Date.now() });
  };

  if (summary) {
    const s = summary.stats;
    return (
      <PracticeSummary
        subtitle={`${t('practice.games.oneTwentyOne.title')} · ${summary.settings.startTarget} → ${s.finalTarget}`}
        meta={formatDuration(summary.startedAt, summary.finishedAt)}
        cards={[
          [t('practice.oneTwentyOne.stats.highestSuccess'), s.highestSuccess ?? t('practice.noStats')],
          [t('practice.oneTwentyOne.stats.successRate'), s.successPercent === null ? t('practice.noStats') : `${s.successPercent.toFixed(0)}%`, `${s.successes}/${s.rounds}`],
          [t('practice.oneTwentyOne.stats.finalTarget'), s.finalTarget],
          [t('practice.oneTwentyOne.stats.bestStreak'), s.bestStreak],
          [t('practice.oneTwentyOne.stats.avgDartsPerSuccess'), s.avgDartsPerSuccess ?? t('practice.noStats')],
          [t('practice.stats.darts'), s.totalDarts]
        ]}
        onPlayAgain={handleStart}
        onChangeSettings={() => setSummary(null)}
      />
    );
  }

  if (!session) {
    const roundsLabel = settings.roundsTarget === null
      ? t('practice.setup.unlimited')
      : t(`practice.oneTwentyOne.roundCount${pluralSuffix(settings.roundsTarget)}`, { count: settings.roundsTarget });
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-4 text-foreground md:p-8">
        <PracticeScreenHeader title={t('practice.games.oneTwentyOne.title')} description={t('practice.oneTwentyOne.rules')} />
        <PracticeSetup
          title={t('practice.oneTwentyOne.setup.title')}
          subtitle={t('practice.oneTwentyOne.setup.subtitle')}
          recap={describeSession({ game: GAME, settings }, t)}
          onStart={handleStart}
        >
          <PracticeField
            icon={Target}
            label={t('practice.oneTwentyOne.setup.startTarget')}
            hint={t('practice.oneTwentyOne.setup.startTargetHint')}
            value={settings.startTarget}
          >
            <div className="flex flex-col gap-2">
              <PracticeChips options={START_OPTIONS} value={settings.startTarget} onChange={(startTarget) => setSettings(s => ({ ...s, startTarget }))} />
              <PracticeNumberInput
                value={START_OPTIONS.includes(settings.startTarget) ? '' : settings.startTarget}
                min={MIN_TARGET}
                max={MAX_TARGET}
                settle={settleTarget}
                label={t('practice.setup.custom')}
                placeholder={t('practice.setup.custom')}
                onCommit={(startTarget) => setSettings(s => ({ ...s, startTarget }))}
              />
            </div>
          </PracticeField>

          <PracticeField
            icon={Repeat}
            label={t('practice.oneTwentyOne.setup.rounds')}
            hint={t('practice.oneTwentyOne.setup.roundsHint')}
            value={roundsLabel}
          >
            <PracticeChips options={ROUND_OPTIONS} value={settings.roundsTarget} onChange={(roundsTarget) => setSettings(s => ({ ...s, roundsTarget }))} render={(n) => (n === null ? t('practice.setup.unlimited') : n)} />
          </PracticeField>

          <PracticeField
            icon={TrendingDown}
            label={t('practice.oneTwentyOne.setup.onFail')}
            hint={t('practice.oneTwentyOne.setup.onFailHint')}
            value={t(`practice.oneTwentyOne.setup.onFail_${settings.onFail}`)}
          >
            <PracticeChips options={['down', 'stay']} value={settings.onFail} onChange={(onFail) => setSettings(s => ({ ...s, onFail }))} render={(v) => t(`practice.oneTwentyOne.setup.onFail_${v}`)} />
          </PracticeField>

          <PracticeField
            icon={Keyboard}
            label={t('practice.setup.scoringMode')}
            value={t(settings.scoringMode === 'turnTotal' ? 'practice.setup.scoringTurnTotal' : 'practice.setup.scoringDart')}
          >
            <PracticeOptionCards
              options={[
                { value: 'dart', label: t('practice.setup.scoringDart'), hint: t('practice.setup.scoringDartHint') },
                { value: 'turnTotal', label: t('practice.setup.scoringTurnTotal'), hint: t('practice.setup.scoringTurnTotalHint') }
              ]}
              value={settings.scoringMode}
              onChange={(scoringMode) => setSettings(s => ({ ...s, scoringMode }))}
            />
          </PracticeField>
        </PracticeSetup>
      </div>
    );
  }

  const stats = computeStats(session);
  const remaining = liveRemaining(session.round);
  const left = visitsLeft(session);
  const roundNumber = session.rounds.length + 1;
  const suggestion = session.round.current.visit.darts.length === 0 ? checkoutData[String(remaining)] : null;
  const lastRound = session.rounds.at(-1);
  const roundText = session.settings.roundsTarget === null
    ? t('practice.oneTwentyOne.round', { current: roundNumber })
    : t('practice.oneTwentyOne.roundOf', { current: roundNumber, total: session.settings.roundsTarget });
  const boardFlash = flash?.type === 'success'
    ? { tone: 'good', text: t('practice.oneTwentyOne.success', { target: flash.target }) }
    : flash?.type === 'fail'
      ? { tone: 'bad', text: t('practice.oneTwentyOne.fail', { target: flash.target }) }
      : flash?.type === 'bust' ? { tone: 'bad', text: t('practice.bust') } : null;

  // One cell per round (a window of ten when the session is longer).
  const { start: from, end: to } = stripWindow(session.rounds.length, session.settings.roundsTarget);
  const roundCells = Array.from({ length: to - from }, (_, k) => {
    const i = from + k;
    const r = session.rounds[i];
    if (r) return { label: r.target, tone: r.success ? 'good' : 'muted' };
    return i === session.rounds.length ? { label: session.target, tone: 'current' } : { label: '', tone: 'empty' };
  });

  return (
    <PracticePlay
      onFinish={handleFinishEarly}
      title={`${t('practice.games.oneTwentyOne.title')} · ${roundText}`}
      subtitle={<>{t('practice.oneTwentyOne.stats.successes')} <b>{stats.successes}/{stats.rounds}</b></>}
    >
      <CheckoutDialog
        pending={pendingCheckout}
        onChange={setPendingCheckout}
        onCancel={() => setPendingCheckout(null)}
        onConfirm={handleConfirmCheckout}
        doubleOutHint={t('practice.checkout.dialogHit')}
        bustHint={t('practice.checkout.dialogBust')}
      />

      <PracticeBoard flash={boardFlash}>
        <div className="flex items-end justify-between gap-3">
          <div className="flex flex-col">
            <PracticeBoardLabel>{t('practice.checkout.target')}</PracticeBoardLabel>
            <PracticeBoardValue className="text-6xl text-muted-foreground">{session.target}</PracticeBoardValue>
          </div>
          <div className="flex flex-col items-end">
            <PracticeBoardLabel className="text-muted-foreground">{t('practice.remaining')}</PracticeBoardLabel>
            <PracticeBoardValue>{remaining}</PracticeBoardValue>
          </div>
        </div>
        <div className="flex items-center justify-between gap-2">
          <PracticeCheckoutHint route={suggestion} />
          <span className="shrink-0 text-xs text-muted-foreground">{t(`practice.oneTwentyOne.visitsLeft${pluralSuffix(left)}`, { count: left })}</span>
        </div>
        <div className="flex gap-2.5">
          {dartPips(session.round, session.settings.scoringMode).map((group, i) => (
            <PracticeStrip key={i} cells={group} className="flex-1 px-0" />
          ))}
        </div>
        {lastRound && (
          <div className={cn('flex h-9 items-center justify-center rounded-lg border font-display text-lg font-bold tracking-wide', lastRound.success ? 'border-primary/40 bg-primary/10 text-primary' : 'bg-muted text-muted-foreground')}>
            {t(lastRound.success ? 'practice.oneTwentyOne.success' : 'practice.oneTwentyOne.fail', { target: session.target })}
          </div>
        )}
      </PracticeBoard>

      <PracticeStrip cells={roundCells} label={roundText} />

      <PracticeKeypad fill>
        {session.settings.scoringMode === 'dart' ? (
          <DartKeypad
            inputMode={inputMode}
            onInputModeChange={setInputMode}
            onDart={handleDart}
            onUndo={handleUndo}
            dartsInVisit={session.round.current.visit.darts.length}
            canUndo={canUndo(session) || x01CanUndo(session.round)}
            disabled={flash !== null}
          />
        ) : (
          <TurnTotalKeypad
            value={turnTotalInput}
            onChange={(next) => { hapticTap(); setTurnTotalInput(next); }}
            onSubmit={handleTurnTotal}
            onUndo={handleUndo}
            canUndo={canUndo(session)}
            useOnScreenKeypad={isOnScreenKeypad}
            disabled={flash !== null}
          />
        )}
      </PracticeKeypad>
    </PracticePlay>
  );
}
