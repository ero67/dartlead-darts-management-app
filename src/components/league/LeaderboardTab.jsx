import React, { useEffect, useState } from 'react';
import { Trophy, RefreshCw, Plus, Star, Crown, Medal } from 'lucide-react';
import { toast } from 'sonner';
import { useLanguage } from '../../contexts/LanguageContext';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { EmptyState } from '../shared/EmptyState';
import { FormDots } from '../shared/DartsAccents';
import { PlayerLink } from './PlayerLink';
import { EndSeasonDialog, PastSeasons, SeasonName } from './Seasons';
import { leagueService } from '../../services/leagueService';
import { currentSeasonName } from '../../utils/leagueSeason';
import { finalsQualifierCount, isFinalsFormat, pickFinalsPlayers } from '../../utils/leagueFinals';
import { compareLeagueRows, leagueTiebreakers } from '../../utils/leagueOrder';
import { winPercent } from '../../utils/standings';
import { cn } from '@/lib/utils';

// Rank and name stay put while the other columns scroll under them on phones.
// Solid background so nothing shows through; on hover the same tint the row
// gets (muted/50), mixed into the card colour so it stays opaque.
const PINNED = 'sticky z-10 bg-card group-hover:bg-[color-mix(in_oklab,var(--muted)_50%,var(--card))]';

export function LeaderboardTab({ league, isManager, isRecalculating, onRecalculate, onSeasonChanged, onCreateTournament }) {
  const { t } = useLanguage();
  // Sorted here too, so a just-saved table order applies without a reload.
  const tiebreakers = leagueTiebreakers(league.scoringRules);
  const leaderboard = [...(league.leaderboard || [])].sort((a, b) => compareLeagueRows(a, b, tiebreakers));
  const finalsCount = Boolean(league.scoringRules?.finalsCountInTable);
  const [matchRecords, setMatchRecords] = useState(null);
  // Follows league.leaderboard, so a recalculation refreshes Win% too.
  useEffect(() => {
    let isStale = false;
    leagueService.getLeagueMatchRecords(league.id, finalsCount)
      .then(records => { if (!isStale) setMatchRecords(records); })
      .catch(error => {
        console.error('Error loading league match records:', error);
        if (!isStale) setMatchRecords(null);
      });
    return () => { isStale = true; };
  }, [league.id, league.leaderboard, finalsCount]);
  const isFinals = isFinalsFormat(league);
  const qualifiers = finalsQualifierCount(league);
  // The line goes under the last player the Finals prefill would pick (it skips inactive members).
  const lastQualifierId = isFinals ? pickFinalsPlayers(leaderboard, league.members, qualifiers).at(-1)?.id : null;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-col">
          <h2 className="text-lg font-semibold tracking-tight">{t('leagues.leaderboard')}</h2>
          <div className="flex min-w-0 items-center gap-1 text-sm text-muted-foreground">
            {isFinals && <span className="shrink-0">{t('leagues.leaguePhase')} ·</span>}
            <SeasonName
              name={currentSeasonName(league, t)}
              canRename={isManager}
              onRename={async (name) => {
                await leagueService.updateLeague(league.id, { season_name: name });
                await onSeasonChanged();
              }}
            >
              <span className="min-w-0 wrap-break-word">{currentSeasonName(league, t)}</span>
            </SeasonName>
          </div>
        </div>
        {isManager && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" disabled={isRecalculating} onClick={onRecalculate} title={t('leagues.recalculate')}>
              <RefreshCw className={cn(isRecalculating && 'animate-spin')} />
              {isRecalculating ? t('common.loading') : t('leagues.recalculate')}
            </Button>
            {leaderboard.length > 0 && <BonusPointsDialog league={league} onSaved={onSeasonChanged} />}
            {leaderboard.length > 0 && <EndSeasonDialog league={league} onEnded={onSeasonChanged} />}
          </div>
        )}
      </div>

      <FinalsChampionCard results={league.finalsResults} />

      {leaderboard.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-3">
          {leaderboard.slice(0, 3).map((entry, index) => (
            <Card
              key={entry.player?.id || index}
              className={cn('flex-row items-center gap-4 px-5 py-4', index === 0 && 'border-primary/30 bg-primary/5')}
            >
              <span className={cn('font-display text-5xl font-semibold leading-none', index === 0 ? 'xmas-hat text-primary' : 'text-muted-foreground/60')}>
                {index + 1}
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <PlayerLink player={entry.player} className="truncate text-left" />
                <FormDots results={entry.last5 || []} />
              </div>
              <div className="flex flex-col items-end leading-none">
                <span className="font-display text-3xl font-semibold">{entry.totalPoints || 0}</span>
                <span className="text-xs text-muted-foreground">{t('leagues.points')}</span>
              </div>
            </Card>
          ))}
        </div>
      )}

      {leaderboard.length > 0 ? (
        <Card className="overflow-x-auto py-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className={cn(PINNED, 'left-0 w-12 min-w-12')}>#</TableHead>
                <TableHead className={cn(PINNED, 'left-12')}>{t('leagues.player')}</TableHead>
                <TableHead className="text-right">{t('leagues.points')}</TableHead>
                <TableHead className="text-right" title={t('common.winPctTitle')}>{t('common.winPct')}</TableHead>
                <TableHead className="text-right">{t('leagues.legs')}</TableHead>
                <TableHead className="text-right" title={t('common.legWinPctTitle')}>{t('common.legWinPct')}</TableHead>
                <TableHead className="text-right">{t('tournaments.title')}</TableHead>
                <TableHead className="text-right">{t('leagues.best')}</TableHead>
                <TableHead className="text-right">{t('leagues.avgPlacement')}</TableHead>
                <TableHead>{t('leagues.form')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {leaderboard.map((entry, index) => {
                const rank = index + 1;
                const record = matchRecords?.get(entry.player?.id);
                return (
                  <TableRow
                    key={entry.player?.id || index}
                    className={cn('group', lastQualifierId && entry.player?.id === lastQualifierId && rank < leaderboard.length && 'border-b-2 border-b-amber-500/60')}
                  >
                    <TableCell className={cn(PINNED, 'left-0 min-w-12 font-display text-lg font-semibold', rank <= 3 ? 'text-primary' : 'text-muted-foreground')}>
                      {rank}
                    </TableCell>
                    <TableCell className={cn(PINNED, 'left-12')}><PlayerLink player={entry.player} /></TableCell>
                    <TableCell className="text-right font-display text-lg font-semibold">{entry.totalPoints || 0}</TableCell>
                    <TableCell className="text-right tabular-nums">{winPercent(record?.won, record?.lost)}</TableCell>
                    <TableCell className="text-right tabular-nums">{entry.legsWon}:{entry.legsLost}</TableCell>
                    <TableCell className="text-right tabular-nums">{winPercent(entry.legsWon, entry.legsLost)}</TableCell>
                    <TableCell className="text-right tabular-nums">{entry.tournamentsPlayed || 0}</TableCell>
                    <TableCell className="text-right tabular-nums">{entry.bestPlacement || '-'}</TableCell>
                    <TableCell className="text-right tabular-nums">{entry.avgPlacement ? entry.avgPlacement.toFixed(1) : '-'}</TableCell>
                    <TableCell><FormDots results={entry.last5 || []} /></TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          {isFinals && (
            <p className="flex items-center gap-2 border-t px-4 py-2.5 text-xs text-muted-foreground">
              <span className="h-0.5 w-4 rounded-full bg-amber-500/60" />
              {t('leagues.qualifiesForFinals', { count: qualifiers })}
            </p>
          )}
        </Card>
      ) : (
        <EmptyState
          icon={Trophy}
          title={t(league.seasons?.length ? 'leagues.newSeasonEmpty' : 'leagues.noResultsYet')}
        >
          {isManager && onCreateTournament && (
            <Button onClick={() => onCreateTournament(league)}>
              <Plus />
              {t('leagues.createTournament')}
            </Button>
          )}
        </EmptyState>
      )}

      <PastSeasons league={league} />
    </div>
  );
}

// This season's completed Finals decide the champion (places 1-4; a shared
// 3rd without a bronze match), the B Final and the Women's Final their own winner. Shown whatever
// the format setting says: it follows the flagged tournaments.
function FinalsChampionCard({ results }) {
  const { t } = useLanguage();
  const main = results?.main || [];
  const bWinner = results?.b?.find(r => r.placement === 1);
  const wWinner = results?.women?.find(r => r.placement === 1);
  if (!main.length && !bWinner && !wWinner) return null;
  const champion = main.find(r => r.placement === 1);
  return (
    <Card className="gap-3 border-amber-500/40 bg-amber-500/5 px-5 py-4">
      {champion && (
        <div className="flex items-center gap-3">
          <Crown className="size-8 shrink-0 text-amber-500" />
          <div className="flex min-w-0 flex-col">
            <span className="text-xs font-medium uppercase tracking-wider text-amber-600 dark:text-amber-400">{t('leagues.leagueChampion')}</span>
            <PlayerLink player={champion.player} className="truncate text-left text-xl font-semibold" />
          </div>
        </div>
      )}
      {main.length > 1 && (
        <ol className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
          {main.filter(r => r.placement > 1).map(r => (
            <li key={r.player?.id} className="flex items-center gap-1.5">
              <span className="font-display font-semibold text-muted-foreground">{r.placement}.</span>
              <PlayerLink player={r.player} />
            </li>
          ))}
        </ol>
      )}
      {bWinner && (
        <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <Medal className="size-4" />
          {t('leagues.bFinalWinner')}:
          <PlayerLink player={bWinner.player} />
        </p>
      )}
      {wWinner && (
        <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <Crown className="size-4 text-violet-500" />
          {t('leagues.womensChampion')}:
          <PlayerLink player={wWinner.player} />
        </p>
      )}
    </Card>
  );
}

// Manager-only: extra (or negative, as a penalty) points on top of tournament
// points. The server trigger recomputes total_points from manual_points.
function BonusPointsDialog({ league, onSaved }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [edited, setEdited] = useState({});
  const [isSaving, setIsSaving] = useState(false);
  const leaderboard = league.leaderboard || [];

  const handleOpenChange = (isOpen) => {
    if (isOpen) setEdited(Object.fromEntries(leaderboard.map(e => [e.player.id, String(e.manualPoints || 0)])));
    setOpen(isOpen);
  };

  const changed = leaderboard.filter(e => (parseInt(edited[e.player.id], 10) || 0) !== (e.manualPoints || 0));

  const handleSave = async () => {
    if (isSaving || changed.length === 0) return;
    setIsSaving(true);
    try {
      for (const entry of changed) {
        await leagueService.setManualPoints(league.id, entry.player.id, parseInt(edited[entry.player.id], 10) || 0);
      }
      toast.success(t('leagues.bonusPointsSaved', { count: changed.length }));
      setOpen(false);
      await onSaved();
    } catch (error) {
      console.error('Error saving bonus points:', error);
      toast.error(t('leagues.bonusPointsFailed'));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => handleOpenChange(true)}>
        <Star />
        {t('leagues.bonusPoints')}
      </Button>
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t('leagues.bonusPoints')}</DialogTitle>
            <DialogDescription>{t('leagues.bonusPointsDescription')}</DialogDescription>
          </DialogHeader>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('leagues.player')}</TableHead>
                <TableHead className="text-right">{t('leagues.tournamentPoints')}</TableHead>
                <TableHead className="w-24 text-right">{t('leagues.bonus')}</TableHead>
                <TableHead className="text-right">{t('leagues.points')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {leaderboard.map(entry => {
                const id = entry.player.id;
                const base = (entry.totalPoints || 0) - (entry.manualPoints || 0);
                return (
                  <TableRow key={id}>
                    <TableCell className="font-medium">{entry.player.name}</TableCell>
                    <TableCell className="text-right tabular-nums text-muted-foreground">{base}</TableCell>
                    <TableCell className="text-right">
                      <Input
                        type="number"
                        inputMode="numeric"
                        step={1}
                        className="ml-auto h-8 w-20 text-right tabular-nums"
                        aria-label={`${t('leagues.bonus')}: ${entry.player.name}`}
                        value={edited[id] ?? ''}
                        onChange={(e) => setEdited(prev => ({ ...prev, [id]: e.target.value }))}
                      />
                    </TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">{base + (parseInt(edited[id], 10) || 0)}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          <DialogFooter>
            <Button variant="outline" onClick={() => handleOpenChange(false)}>{t('common.cancel')}</Button>
            <Button onClick={handleSave} disabled={isSaving || changed.length === 0}>
              {isSaving ? t('common.loading') : t('common.save')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
