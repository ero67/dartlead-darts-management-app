import React, { useRef } from 'react';
import { X } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { LegTable, MatchCompare } from './LiveMatchWindow';
import { liveX01Stats } from '../../utils/liveMatchStats';
import { boardNumberOf } from '../../utils/tvStage';
import { cn } from '@/lib/utils';

// A live X01 match pinned on the TV beside the boards, read from across the
// room. `match` is the live row; the last row with stats stays on screen, so
// the scorer's thin new-leg snapshot never blanks it. The TV removes the panel
// once the match leaves the live list.
export function TvMatchPanel({ match, label, onClose }) {
  const { t } = useLanguage();
  const lastMatch = useRef(null);
  if (liveX01Stats(match)) lastMatch.current = match;
  const row = lastMatch.current;
  const stats = liveX01Stats(row);
  if (!stats) return null;

  const current = stats.legs[stats.legs.length - 1];
  const isLegRunning = !stats.isDecided && current.winner === null;
  const throwing = isLegRunning && (row.current_player === 0 || row.current_player === 1) ? row.current_player : null;
  const names = [row.player1?.name || t('common.unknown'), row.player2?.name || t('common.unknown')];
  const board = boardNumberOf(row);
  // Newest four only: in a long match the list would squeeze out the current leg.
  const earlier = stats.legs.slice(0, -1).reverse().slice(0, 4);

  return (
    <section className="flex h-full min-h-0 flex-col gap-4 rounded-xl border bg-card p-4 text-foreground tv:gap-[1rem] tv:p-[1.25rem]">
      <header className="flex items-center gap-3">
        <span className="min-w-0 flex-1 truncate text-base text-muted-foreground tabular-nums tv:text-[1.25rem]">
          {[label, `${t('liveMatches.firstTo')} ${row.legs_to_win || 3}`, board && `${t('tv.board')} ${board}`].filter(Boolean).join(' · ')}
        </span>
        <Badge variant="live" className="tv:text-[1.125rem]">{t('liveMatches.live')}</Badge>
        <Button variant="ghost" size="icon-lg" onClick={onClose} title={t('common.close')} aria-label={t('common.close')}>
          <X className="size-6" />
        </Button>
      </header>

      <div className="flex flex-col gap-1">
        {[0, 1].map((i) => {
          const p = stats.players[i];
          const sub = [p.legAverage !== null && `${t('liveMatches.legAvg')} ${p.legAverage.toFixed(1)}`, t('liveMatches.dartsCount', { count: p.legDarts })].filter(Boolean).join(' · ');
          return (
            <div key={i} className={cn('grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-4 rounded-lg border-l-[0.375rem] border-transparent px-3 py-1', throwing === i && 'border-primary bg-primary/10')}>
              <div className="flex min-w-0 flex-col">
                <span className="truncate text-xl font-semibold tv:text-[2rem]">{names[i]}</span>
                <span className="truncate text-sm text-muted-foreground tabular-nums tv:text-[1.25rem]">{sub}</span>
              </div>
              <span className="min-w-[2em] rounded-full bg-muted px-[0.5em] text-center font-display text-lg font-semibold text-muted-foreground tv:text-[1.75rem]">{row[`player${i + 1}_legs`] || 0}</span>
              <span className="min-w-[4ch] text-right font-display text-4xl font-semibold tabular-nums tv:text-[3rem]">{p.average === null ? '—' : p.average.toFixed(1)}</span>
            </div>
          );
        })}
      </div>

      {/* Shrinks only when the leg outgrows the panel; then the oldest visits clip at the top. */}
      <div className="flex min-h-0 shrink flex-col gap-1">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground tv:text-[1.125rem]">
          {t('liveMatches.leg')} {current.leg}{isLegRunning ? ` · ${t('liveMatches.now')}` : ''}
        </h3>
        <div className="flex min-h-0 flex-col justify-end overflow-hidden">
          <LegTable leg={current} names={names} throwing={throwing} t={t} className="tv:text-[1.5rem]" />
        </div>
      </div>

      {earlier.length > 0 && (
        <ul className="mt-auto flex flex-col gap-1 text-sm text-muted-foreground tabular-nums tv:text-[1.25rem]">
          {earlier.map((leg) => (
            <li key={leg.leg} className="truncate">
              {[
                `${t('liveMatches.leg')} ${leg.leg}`,
                leg.winner !== null && t('liveMatches.legWonBy', { name: names[leg.winner] }),
                leg.winnerDarts !== null && t('liveMatches.dartsCount', { count: leg.winnerDarts })
              ].filter(Boolean).join(' · ')}
            </li>
          ))}
        </ul>
      )}

      <MatchCompare players={stats.players} t={t} className={cn('tv:text-[1.375rem]', earlier.length === 0 && 'mt-auto')} />
    </section>
  );
}
