import React, { useRef } from 'react';
import { ChevronRight } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { useCloseOnBack } from '../../hooks/useCloseOnBack';
import { Badge } from '@/components/ui/badge';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { liveStatsLine, liveX01Stats } from '../../utils/liveMatchStats';
import { boardNumberOf } from '../../utils/tvStage';
import { cn } from '@/lib/utils';

const fmt1 = (v) => (v === null || v === undefined ? '—' : v.toFixed(1));
const show = (v) => (v === null || v === undefined ? '—' : v);

// One leg's visits side by side: score, then score left after it.
export function LegTable({ leg, names, throwing, t, className }) {
  const rows = Math.max(leg.visits[0].length, leg.visits[1].length, throwing === null ? 0 : leg.visits[throwing].length + 1);
  const cell = (player, i) => {
    const v = leg.visits[player][i];
    if (!v) {
      return throwing === player && i === leg.visits[player].length
        ? <td colSpan={2} className="px-1 py-0.5 text-right italic text-muted-foreground">{t('liveMatches.throwing')}</td>
        : <td colSpan={2} />;
    }
    return (
      <>
        <td className={cn('px-1 py-0.5 text-right font-semibold', v.score >= 100 && 'text-primary')}>{v.score}</td>
        <td className="px-1 py-0.5 text-right text-muted-foreground">{v.left}</td>
      </>
    );
  };
  return (
    <table className={cn('w-full text-sm tabular-nums', className)}>
      <thead>
        <tr className="text-[0.85em] text-muted-foreground">
          <th />
          <th colSpan={2} className="truncate px-1 text-right font-medium">{names[0]}</th>
          <th colSpan={2} className="truncate px-1 text-right font-medium">{names[1]}</th>
        </tr>
      </thead>
      <tbody>
        {Array.from({ length: rows }, (_, i) => (
          <tr key={i}>
            <td className="w-6 text-muted-foreground">{i + 1}</td>
            {cell(0, i)}
            {cell(1, i)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// Both players side by side: average, 100+, 180 (only once someone hit one),
// best visit, highest checkout. The better value of each row is green.
export function MatchCompare({ players: [a, b], t, className }) {
  const rows = [
    { key: 'avg', label: t('matchStats.average'), a: a.average, b: b.average, fmt: fmt1 },
    { key: '100', label: '100+', a: a.hundredPlus, b: b.hundredPlus },
    ...(a.oneEighties || b.oneEighties ? [{ key: '180', label: '180', a: a.oneEighties, b: b.oneEighties }] : []),
    { key: 'best', label: t('liveMatches.bestVisit'), a: a.bestVisit, b: b.bestVisit },
    { key: 'co', label: t('matchStats.highestCheckout'), a: a.highestCheckout, b: b.highestCheckout }
  ];
  return (
    <div className={cn('text-sm tabular-nums', className)}>
      {rows.map((r) => {
        const better = r.a !== null && r.b !== null && r.a !== r.b ? (r.a > r.b ? 0 : 1) : null;
        const f = r.fmt || show;
        return (
          <div key={r.key} className="grid grid-cols-[1fr_auto_1fr] gap-3 border-b py-1 last:border-0">
            <span className={cn('font-semibold', better === 0 && 'text-primary')}>{f(r.a)}</span>
            <span className="text-center text-[0.85em] text-muted-foreground">{r.label}</span>
            <span className={cn('text-right font-semibold', better === 1 && 'text-primary')}>{f(r.b)}</span>
          </div>
        );
      })}
    </div>
  );
}

// A live X01 match visit by visit, for viewers on the Live tab and the TV.
// `match` is the row the page keeps fresh; undefined once it left the live
// list (finished). The last row with usable stats stays on screen, so the
// scorer's thin new-leg snapshot never blanks it. `final` ({ player1Legs,
// player2Legs }) is the saved result, when the page has it.
export function LiveMatchWindow({ match, label, final, onClose }) {
  const { t } = useLanguage();
  useCloseOnBack(true, onClose);
  const lastMatch = useRef(match);
  const lastLabel = useRef(label);
  if (match && liveX01Stats(match)) lastMatch.current = match;
  if (label) lastLabel.current = label;
  const row = lastMatch.current;
  const stats = liveX01Stats(row);
  if (!stats) return null;

  const isFinished = !match || stats.isDecided;
  const current = stats.legs[stats.legs.length - 1];
  // The leg-winning visit arrives before the next leg starts: nobody is throwing.
  const isLegRunning = !isFinished && current.winner === null;
  // The match ended but the last row we saw is from before the checkout: its
  // numbers are not the final ones, so only the final legs are shown.
  const isOutdated = isFinished && !stats.isDecided;
  const legsOf = (i) => (isOutdated ? final?.[`player${i + 1}Legs`] : row[`player${i + 1}_legs`] || 0);
  const names = [row.player1?.name || t('common.unknown'), row.player2?.name || t('common.unknown')];
  const throwing = !isLegRunning || (row.current_player !== 0 && row.current_player !== 1) ? null : row.current_player;
  const board = boardNumberOf(row);
  const earlier = stats.legs.slice(0, -1).reverse();

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="flex max-h-[90dvh] flex-col gap-4 overflow-y-auto text-foreground sm:max-w-md [&>*]:shrink-0">
        <DialogHeader className="flex-row items-center justify-between gap-3 space-y-0 pr-8">
          <DialogTitle className="truncate text-sm font-normal text-muted-foreground tabular-nums">
            {[lastLabel.current, `${t('liveMatches.firstTo')} ${row.legs_to_win || 3}`, board && `${t('tv.board')} ${board}`].filter(Boolean).join(' · ')}
          </DialogTitle>
          {isFinished
            ? <Badge variant="secondary">{t('liveMatches.finished')}</Badge>
            : <Badge variant="live">{t('liveMatches.live')}</Badge>}
        </DialogHeader>

        <div className="overflow-hidden rounded-xl border">
          {[0, 1].map((i) => (
            <div key={i} className={cn('grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 border-l-4 border-transparent px-3 py-2', throwing === i && 'border-l-primary bg-primary/10')}>
              <div className="min-w-0">
                <div className="truncate font-semibold">{names[i]}</div>
                {!isOutdated && <div className="text-xs text-muted-foreground tabular-nums">{liveStatsLine(stats.players[i], t, { withLeg: true })}</div>}
              </div>
              {isOutdated
                ? <span className="font-display text-3xl font-semibold tabular-nums">{legsOf(i) ?? ''}</span>
                : <span className="rounded-full bg-muted px-2 font-semibold text-muted-foreground tabular-nums">{legsOf(i)}</span>}
              {!isOutdated && <span className="min-w-[3ch] text-right font-display text-3xl font-semibold tabular-nums">{row[`player${i + 1}_current_score`]}</span>}
            </div>
          ))}
        </div>

        {!isOutdated && (<>
        <section className="flex flex-col gap-1">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {t('liveMatches.leg')} {current.leg}{isLegRunning ? ` · ${t('liveMatches.now')}` : ''}
          </h3>
          <LegTable leg={current} names={names} throwing={throwing} t={t} />
        </section>

        {earlier.length > 0 && (
          <section className="flex flex-col gap-1">
            {earlier.map((leg) => (
              <Collapsible key={leg.leg} className="rounded-lg border">
                <CollapsibleTrigger className="group flex w-full items-center justify-between gap-2 px-3 py-2 text-sm text-muted-foreground">
                  <span>
                    {t('liveMatches.leg')} {leg.leg}
                    {leg.winner !== null && ` · ${t('liveMatches.legWonBy', { name: names[leg.winner] })}`}
                  </span>
                  <span className="flex items-center gap-1 tabular-nums">
                    {leg.winnerDarts !== null && t('liveMatches.dartsCount', { count: leg.winnerDarts })}
                    <ChevronRight className="size-4 transition-transform group-data-[state=open]:rotate-90" />
                  </span>
                </CollapsibleTrigger>
                <CollapsibleContent className="px-3 pb-2">
                  <LegTable leg={leg} names={names} throwing={null} t={t} />
                </CollapsibleContent>
              </Collapsible>
            ))}
          </section>
        )}

        <section className="flex flex-col gap-1">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t('matchStats.title')}</h3>
          <MatchCompare players={stats.players} t={t} />
        </section>
        </>)}
      </DialogContent>
    </Dialog>
  );
}
