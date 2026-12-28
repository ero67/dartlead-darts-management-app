import React, { useState } from 'react';
import { useLanguage } from '../../contexts/LanguageContext';
import { raceTicks, spreadLabels } from '../../utils/seasonRecap';
import { cn } from '@/lib/utils';

const HEIGHT = 240; // px, matches h-60 below
const LABEL_GAP = 26;

// "R. Hudák": the space next to the chart on a phone is too narrow for full names.
const shortName = (name) => {
  const parts = (name || '').trim().split(/\s+/);
  return parts.length > 1 ? `${parts[0][0]}. ${parts.slice(1).join(' ')}` : parts[0];
};

// Total points after each round (buildPointsRace). One player is followed in
// green, the rest stay grey. Lines live in a stretched 0-100 SVG and all text is
// HTML, like the average chart on the Statistics tab.
export function PointsRaceChart({ race }) {
  const { t } = useLanguage();
  const { steps, series } = race;
  const [followedId, setFollowedId] = useState(series[0].player.id);
  const [stepIndex, setStepIndex] = useState(steps.length - 1);

  const ticks = raceTicks(series.flatMap(s => s.values));
  const lo = ticks[0];
  const hi = ticks.at(-1);
  const x = (i) => (i / (steps.length - 1)) * 100;
  const y = (v) => 100 - ((v - lo) / (hi - lo)) * 100;
  const labelTops = spreadLabels(series.map(s => (y(s.values.at(-1)) / 100) * HEIGHT), LABEL_GAP, HEIGHT);
  // The followed player is drawn last, on top of the others.
  const drawOrder = [...series].sort((a, b) => (a.player.id === followedId) - (b.player.id === followedId));

  const stepLabel = (step) => {
    if (step.kind === 'final') return t('leagues.finalTotals');
    if (step.kind === 'main') return t('leagues.afterFinals');
    return t('leagues.afterRound', { number: step.number });
  };
  const axisLabel = (step) => (step.kind === 'final' ? '✓' : step.kind === 'main' ? 'F' : step.number);
  // At most about 8 axis labels, so long seasons stay readable on a phone; the last step always has one.
  const every = Math.ceil(steps.length / 8);
  const hasAxisLabel = (i) => i === steps.length - 1 || (i % every === 0 && steps.length - 1 - i >= every);
  const totals = series
    .map(s => ({ name: s.player.name, value: s.values[stepIndex] }))
    .sort((a, b) => b.value - a.value)
    .map(s => `${s.name} ${s.value}`)
    .join(' · ');

  const handlePointer = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width));
    setStepIndex(Math.round(ratio * (steps.length - 1)));
  };
  const handleKeyDown = (e) => {
    const move = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, Home: -steps.length, End: steps.length }[e.key];
    if (!move) return;
    e.preventDefault();
    setStepIndex(current => Math.min(steps.length - 1, Math.max(0, current + move)));
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-[1.75rem_minmax(0,1fr)_6.5rem] gap-x-2 gap-y-1.5 pt-2 sm:grid-cols-[1.75rem_minmax(0,1fr)_9rem]">
        <div className="relative h-60 text-xs tabular-nums text-muted-foreground">
          {ticks.map(v => (
            <span key={v} className="absolute right-0 -translate-y-1/2" style={{ top: `${y(v)}%` }}>{v}</span>
          ))}
        </div>
        <div
          role="slider"
          tabIndex={0}
          aria-label={t('leagues.pointsRace')}
          aria-valuemin={1}
          aria-valuemax={steps.length}
          aria-valuenow={stepIndex + 1}
          aria-valuetext={`${stepLabel(steps[stepIndex])}: ${totals}`}
          onPointerDown={handlePointer}
          onPointerMove={handlePointer}
          onKeyDown={handleKeyDown}
          className="h-60 cursor-crosshair touch-pan-y rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-full w-full overflow-visible" aria-hidden="true">
            {ticks.map(v => (
              <line key={v} x1="0" x2="100" y1={y(v)} y2={y(v)} className="stroke-border" strokeWidth="1" vectorEffect="non-scaling-stroke" />
            ))}
            <line x1={x(stepIndex)} x2={x(stepIndex)} y1="0" y2="100" className="stroke-muted-foreground" strokeWidth="1" strokeDasharray="2 3" vectorEffect="non-scaling-stroke" />
            {drawOrder.map(({ player, values }) => {
              const isFollowed = player.id === followedId;
              const stroke = isFollowed ? 'stroke-primary' : 'stroke-muted-foreground/70';
              return (
                <g key={player.id}>
                  <polyline
                    points={values.map((v, i) => `${x(i)},${y(v)}`).join(' ')}
                    fill="none"
                    className={stroke}
                    strokeWidth={isFollowed ? 3 : 1.5}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                  />
                  {/* A dot as a zero-length line: a <circle> would stretch into an oval here. */}
                  <line
                    x1={x(stepIndex)} x2={x(stepIndex)} y1={y(values[stepIndex])} y2={y(values[stepIndex])}
                    className={stroke}
                    strokeWidth={isFollowed ? 10 : 7}
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                  />
                </g>
              );
            })}
          </svg>
        </div>
        <div className="relative h-60">
          {series.map((s, i) => {
            const isFollowed = s.player.id === followedId;
            return (
              <button
                key={s.player.id}
                type="button"
                aria-pressed={isFollowed}
                onClick={() => setFollowedId(s.player.id)}
                style={{ top: labelTops[i] }}
                className={cn(
                  'absolute inset-x-0 flex h-6.5 -translate-y-1/2 items-center gap-1.5 rounded-sm px-1.5 text-left text-xs outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring',
                  isFollowed ? 'font-semibold text-foreground' : 'text-muted-foreground'
                )}
              >
                <span className={cn('hidden h-0.75 w-2.5 shrink-0 rounded-full sm:block', isFollowed ? 'bg-primary' : 'bg-muted-foreground/70')} />
                <span className="min-w-0 flex-1 truncate sm:hidden" aria-hidden="true">{shortName(s.player.name)}</span>
                <span className="min-w-0 flex-1 truncate max-sm:sr-only">{s.player.name}</span>
                <span className="font-display text-base font-semibold tabular-nums">{s.values.at(-1)}</span>
              </button>
            );
          })}
        </div>
        <span />
        <div className="relative h-4 text-xs tabular-nums text-muted-foreground" aria-hidden="true">
          {steps.map((step, i) => hasAxisLabel(i) && (
            <span key={step.id} className="absolute -translate-x-1/2" style={{ left: `${x(i)}%` }} title={step.name || stepLabel(step)}>{axisLabel(step)}</span>
          ))}
        </div>
      </div>
      <p className="min-h-10 border-t pt-2.5 text-sm text-muted-foreground" aria-hidden="true">
        <span className="font-medium text-foreground">{stepLabel(steps[stepIndex])}</span> · {totals}
      </p>
    </div>
  );
}
