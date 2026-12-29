import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Crown, Flag, Pencil, X } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { leagueService } from '../../services/leagueService';
import { isFinalsFormat, seasonChampion } from '../../utils/leagueFinals';
import { currentSeasonName, defaultSeasonName, formatSeasonDates, seasonStartYear } from '../../utils/leagueSeason';
import { toast } from 'sonner';

// "Current season / past seasons / all time" for statistics and head-to-head.
// Nothing to choose until a season has ended.
export function SeasonSelect({ league, value, onChange, disabled }) {
  const { t } = useLanguage();
  if (!league.seasons?.length) return null;
  return (
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger size="sm" className="w-full sm:w-56" aria-label={t('leagues.season')}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="current">{currentSeasonName(league, t)}</SelectItem>
        {league.seasons.map(s => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
        <SelectItem value="all">{t('leagues.allTime')}</SelectItem>
      </SelectContent>
    </Select>
  );
}

// Shows children (the season's name); with canRename a pencil turns it into a form.
export function SeasonName({ name, canRename, onRename, children }) {
  const { t } = useLanguage();
  const [isRenaming, setIsRenaming] = useState(false);
  const [newName, setNewName] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const handleRename = async (e) => {
    e.preventDefault();
    if (isSaving || !newName.trim()) return;
    setIsSaving(true);
    try {
      await onRename(newName.trim());
      setIsRenaming(false);
    } catch (error) {
      console.error('Error renaming season:', error);
      toast.error(t('leagues.renameSeasonFailed'));
    } finally {
      setIsSaving(false);
    }
  };

  if (isRenaming) {
    return (
      <form className="flex min-w-0 items-center gap-2 text-foreground" onSubmit={handleRename}>
        <Input value={newName} maxLength={100} onChange={(e) => setNewName(e.target.value)} aria-label={t('leagues.seasonName')} autoFocus />
        <Button type="submit" size="icon" disabled={isSaving || !newName.trim()} aria-label={t('common.save')}><Check /></Button>
        <Button type="button" size="icon" variant="ghost" onClick={() => setIsRenaming(false)} aria-label={t('common.cancel')}><X /></Button>
      </form>
    );
  }
  return (
    <div className="flex min-w-0 items-center gap-1">
      {children}
      {canRename && (
        <Button variant="ghost" size="icon-sm" className="text-muted-foreground" onClick={() => { setNewName(name); setIsRenaming(true); }} aria-label={t('leagues.renameSeason')} title={t('leagues.renameSeason')}>
          <Pencil />
        </Button>
      )}
    </div>
  );
}

export function EndSeasonDialog({ league, onEnded }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [endedName, setEndedName] = useState('');
  const [nextName, setNextName] = useState('');
  const [isEnding, setIsEnding] = useState(false);

  // Prefill on open: the current name, and the season after it.
  const handleOpenChange = (isOpen) => {
    if (isOpen) {
      setEndedName(currentSeasonName(league, t));
      const nextYear = Math.max(seasonStartYear(Date.now()), seasonStartYear(league.seasonStartedAt || Date.now()) + 1);
      setNextName(defaultSeasonName(nextYear, t));
    }
    setOpen(isOpen);
  };

  const handleEnd = async () => {
    if (isEnding || !endedName.trim()) return;
    setIsEnding(true);
    try {
      await leagueService.endSeason(league.id, endedName.trim(), nextName.trim());
      toast.success(t('leagues.seasonEnded', { name: endedName.trim() }));
      setOpen(false);
      await onEnded();
    } catch (error) {
      console.error('Error ending season:', error);
      const code = error?.message;
      toast.error(code === 'round_in_progress' ? t('leagues.endSeasonRoundRunning')
        : code === 'empty_season' ? t('leagues.endSeasonEmpty')
        : t('leagues.endSeasonFailed'));
    } finally {
      setIsEnding(false);
    }
  };

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => handleOpenChange(true)}>
        <Flag />
        {t('leagues.endSeason')}
      </Button>
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('leagues.endSeason')}</DialogTitle>
            <DialogDescription>{t('leagues.endSeasonDescription')}</DialogDescription>
          </DialogHeader>
          {isFinalsFormat(league) && !league.finalsResults?.main?.length && (
            <p className="text-sm text-muted-foreground">{t('leagues.endSeasonNoFinals')}</p>
          )}
          {/* Unplayed Finals end with the season (end_league_season), so the next season can have its own. */}
          {(league.tournaments || []).some(tour => tour.league_final && !tour.season_id && tour.status !== 'completed') && (
            <p className="text-sm text-amber-600 dark:text-amber-400">{t('leagues.endSeasonUnplayedFinals')}</p>
          )}
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="ended-season-name">{t('leagues.endedSeasonName')}</Label>
              <Input id="ended-season-name" value={endedName} maxLength={100} onChange={(e) => setEndedName(e.target.value)} />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="next-season-name">{t('leagues.nextSeasonName')}</Label>
              <Input id="next-season-name" value={nextName} maxLength={100} onChange={(e) => setNextName(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => handleOpenChange(false)}>{t('common.cancel')}</Button>
            <Button variant="destructive" onClick={handleEnd} disabled={isEnding || !endedName.trim()}>
              <Flag />
              {isEnding ? t('common.loading') : t('leagues.endSeason')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function PastSeasons({ league }) {
  const { t, language } = useLanguage();
  const seasons = league.seasons || [];
  if (!seasons.length) return null;

  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-base font-semibold tracking-tight">{t('leagues.pastSeasons')}</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        {seasons.map(season => {
          const champion = seasonChampion(season);
          return (
            <Card key={season.id} className="flex-row items-center gap-4 px-4 py-3.5">
              <Crown className="size-6 shrink-0 text-amber-500" aria-hidden="true" />
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-semibold">{season.name}</span>
                <span className="text-xs text-muted-foreground">{formatSeasonDates(season, language)}</span>
                <span className="truncate text-sm">
                  {!champion
                    ? t('leagues.noResultsYet')
                    : season.podium?.length
                      ? t('leagues.finalsChampion', { name: champion.name })
                      : t('leagues.champion', { name: champion.name, points: champion.points })}
                </span>
              </div>
              <Button asChild variant="outline" size="sm">
                <Link to={`/league/${league.id}/season/${season.id}`}>{t('leagues.viewSeason')}</Link>
              </Button>
            </Card>
          );
        })}
      </div>
    </section>
  );
}
