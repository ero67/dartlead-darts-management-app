import React, { useState } from 'react';
import { Activity, BarChart3, Check, Play, Star, Target } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '../shared/EmptyState';
import { CricketMarksTable } from '../cricket/CricketMarksTable';
import { LiveMatchWindow } from '../match/LiveMatchWindow';
import { isCricketGame } from '../../lib/cricket';
import { liveStatsLine, liveX01Stats } from '../../utils/liveMatchStats';
import { useLastVisits } from '@/hooks/useLastVisits';
import { cn } from '@/lib/utils';

// What the player just threw, shown for a few seconds (see useLastVisits).
export function LastVisitChip({ visit, t, className }) {
  if (!visit) return null;
  return (
    <span
      key={visit.at}
      className={cn(
        'inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-display font-semibold tabular-nums animate-in fade-in zoom-in-95 duration-300',
        visit.kind === 'bust' ? 'bg-live/15 text-live' : 'bg-primary/15 text-primary',
        className
      )}
    >
      {visit.kind === 'leg' && <Check className="size-[0.8em]" aria-label={t('liveMatches.legWon')} />}
      {visit.kind === 'bust' ? t('liveMatches.bust') : visit.value}
    </span>
  );
}

function LivePlayerRow({ name, legs, score, isActive, visit, stats, t }) {
  const line = liveStatsLine(stats, t);
  return (
    <div className={cn('flex items-center justify-between gap-3 rounded-lg px-3 py-2', isActive && 'bg-primary/10')}>
      <div className="flex min-w-0 items-center gap-2">
        {isActive && (
          <Play className="size-3.5 shrink-0 fill-current text-primary" aria-label={t('management.playerTurn')} />
        )}
        <div className="flex min-w-0 flex-col">
          <span className="truncate text-lg font-medium">{name}</span>
          {line && <span className="text-xs text-muted-foreground tabular-nums">{line}</span>}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-3">
        <LastVisitChip visit={visit} t={t} className="text-xl" />
        <Badge variant="secondary" className="tabular-nums">{legs}</Badge>
        <span className="min-w-[3ch] text-right font-display text-5xl font-semibold tabular-nums">{score}</span>
      </div>
    </div>
  );
}

// `liveMatches` is already filtered to this tournament and sorted (favorites first).
// `finalOf(id)` gives a finished match's saved result, for the open window.
export function LiveMatchesTab({ liveMatches, favoriteMatchIds, toggleFavoriteMatch, finalOf, t }) {
  const lastVisits = useLastVisits(liveMatches);
  const [openMatchId, setOpenMatchId] = useState(null);
  const openMatch = liveMatches.find((m) => m.id === openMatchId);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
          <Activity className="size-5 text-muted-foreground" />
          {t('management.liveMatches')}
        </h2>
        <p className="text-sm text-muted-foreground tabular-nums">
          {liveMatches.length} {t('management.matchesInProgress')}
        </p>
      </div>

      {liveMatches.length === 0 ? (
        <EmptyState icon={Activity} title={t('management.noLiveMatches')} description={t('management.noLiveMatchesDescription')} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {liveMatches.map(match => {
            const isFavorite = favoriteMatchIds.has(match.id);
            const stats = liveX01Stats(match);
            // Only trusted X01 rows open the live window (not Cricket, not older apps).
            const open = stats ? () => setOpenMatchId(match.id) : undefined;
            return (
              <Card
                key={match.id}
                // The whole card is a mouse/touch target; keyboard and screen
                // readers use the stats button next to the star.
                className={cn('gap-3 bg-card p-4 text-foreground', isFavorite && 'border-amber-500/50', open && 'cursor-pointer transition-colors hover:bg-accent/40')}
                onClick={open}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-3 font-mono text-xs text-muted-foreground tabular-nums">
                    {match.live_board_number ? (
                      <span className="flex items-center gap-1">
                        <Target className="size-3" />
                        {t('deviceSettings.board')} {match.live_board_number}
                      </span>
                    ) : null}
                    <span>{t('management.firstTo')} {match.legs_to_win || 3}</span>
                  </div>
                  <div className="flex items-center gap-1">
                    {open && (
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={(e) => { e.stopPropagation(); open(); }}
                        title={t('liveMatches.openMatch')}
                        aria-label={`${t('liveMatches.openMatch')}: ${match.player1?.name || ''} – ${match.player2?.name || ''}`}
                      >
                        <BarChart3 />
                      </Button>
                    )}
                    <Badge variant="live">
                      <Activity />
                      {t('management.live')}
                    </Badge>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={(e) => { e.stopPropagation(); toggleFavoriteMatch(match.id); }}
                      title={t('management.toggleFavorite')}
                      aria-label={t('management.toggleFavorite')}
                      aria-pressed={isFavorite}
                    >
                      <Star className={cn(isFavorite && 'fill-current text-amber-500')} />
                    </Button>
                  </div>
                </div>

                {isCricketGame(match.game_type) ? (
                  <CricketMarksTable
                    size="sm"
                    players={[
                      { name: match.player1?.name || t('common.unknown'), points: match.player1_current_score ?? 0, legs: match.player1_legs || 0 },
                      { name: match.player2?.name || t('common.unknown'), points: match.player2_current_score ?? 0, legs: match.player2_legs || 0 }
                    ]}
                    marks={match.live_state?.marks}
                    thrower={match.current_player}
                  />
                ) : (
                  <div className="flex flex-col gap-1">
                    <div className="px-3 text-right text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{t('management.legs')}</div>
                    <LivePlayerRow
                      name={match.player1?.name || t('common.unknown')}
                      legs={match.player1_legs || 0}
                      score={match.player1_current_score || 501}
                      isActive={match.current_player === 0}
                      visit={lastVisits[match.id]?.player === 0 ? lastVisits[match.id] : null}
                      stats={stats?.players[0]}
                      t={t}
                    />
                    <LivePlayerRow
                      name={match.player2?.name || t('common.unknown')}
                      legs={match.player2_legs || 0}
                      score={match.player2_current_score || 501}
                      isActive={match.current_player === 1}
                      visit={lastVisits[match.id]?.player === 1 ? lastVisits[match.id] : null}
                      stats={stats?.players[1]}
                      t={t}
                    />
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  {match.group && <span>{match.group.name}</span>}
                  {match.current_leg ? <span className="tabular-nums">{t('management.leg')} {match.current_leg}</span> : null}
                  {match.live_device_name && <span className="truncate">{match.live_device_name}</span>}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {openMatchId && (
        <LiveMatchWindow match={openMatch} label={openMatch?.group?.name} final={finalOf?.(openMatchId)} onClose={() => setOpenMatchId(null)} />
      )}
    </div>
  );
}
