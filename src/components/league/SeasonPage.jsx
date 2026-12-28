import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, CalendarX, Check, ChevronDown, ChevronRight, Crown, Medal, Pencil, Trophy, X } from 'lucide-react';
import { toast } from 'sonner';
import { useAdmin } from '../../contexts/AdminContext';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { useLeague } from '../../contexts/LeagueContext';
import { BoardMotif } from '../shared/DartsAccents';
import { EmptyState } from '../shared/EmptyState';
import { FinalsNightBadge } from '../shared/FinalsNightBadge';
import { FINAL_KINDS } from '../../utils/leagueFinals';
import { LeagueLogo } from '../shared/LeagueLogo';
import { RankMedal } from '../shared/RankMedal';
import { LeagueLoadState } from './LeagueLoadState';
import { PlayerLink } from './PlayerLink';
import { PointsRaceChart } from './PointsRaceChart';
import { LeagueStatsBoards } from './StatisticsTab';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { leagueService } from '../../services/leagueService';
import { formatSeasonDates } from '../../utils/leagueSeason';
import { buildPointsRace, roundWinners, roundsWon, seasonRounds } from '../../utils/seasonRecap';
import { winPercent } from '../../utils/standings';
import { cn } from '@/lib/utils';

const TOP_PLAYERS = 5;
const LAST_ROUNDS = 4;

const initials = (name) => (name || '?').split(/\s+/).map(w => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();

// One finished season of a league on a page of its own.
export function SeasonPage({ leagueId, seasonId }) {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const { currentLeague, selectLeague } = useLeague();
  const [hasLoadError, setHasLoadError] = useState(false);
  const requestedLeagueId = useRef(null);

  // Once per league, like LeagueDetail: selectLeague is a new function on every render.
  useEffect(() => {
    if (requestedLeagueId.current === leagueId) return;
    requestedLeagueId.current = leagueId;
    setHasLoadError(false);
    selectLeague(leagueId).catch(() => setHasLoadError(true));
  }, [leagueId, selectLeague]);

  if (!currentLeague || currentLeague.id !== leagueId) {
    return <LeagueLoadState path={`/league/${leagueId}/season/${seasonId}`} hasError={hasLoadError} onBack={() => navigate('/leagues')} />;
  }

  const season = (currentLeague.seasons || []).find(s => s.id === seasonId);
  if (!season) {
    return (
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 p-4 text-foreground md:p-8">
        <EmptyState icon={CalendarX} title={t('leagues.seasonNotFound')}>
          <Button asChild>
            <Link to={`/league/${leagueId}`}><ArrowLeft />{t('leagues.backToLeague')}</Link>
          </Button>
        </EmptyState>
      </div>
    );
  }
  return <SeasonRecap key={season.id} league={currentLeague} season={season} onRenamed={() => selectLeague(leagueId)} />;
}

function SeasonRecap({ league, season, onRenamed }) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const { isAdmin } = useAdmin();
  const isManager = !!user && (isAdmin || league.createdBy === user.id || (league.managerIds || []).includes(user.id));

  const rounds = seasonRounds(league.tournaments, season.id);
  const roundIds = rounds.map(r => r.id).join(',');
  const [roundData, setRoundData] = useState(null); // { results, matchCount } | { hasFailed: true }
  const [stats, setStats] = useState(null); // getLeagueStatistics | { hasFailed: true }

  useEffect(() => {
    let isStale = false;
    leagueService.getSeasonResults(roundIds ? roundIds.split(',') : [])
      .then(data => { if (!isStale) setRoundData(data); })
      .catch(error => {
        console.error('Error loading season results:', error);
        if (!isStale) setRoundData({ hasFailed: true });
      });
    leagueService.getLeagueStatistics(league.id, season.id)
      .then(data => { if (!isStale) setStats(data); })
      .catch(error => {
        console.error('Error loading season statistics:', error);
        if (!isStale) setStats({ hasFailed: true });
      });
    return () => { isStale = true; };
  }, [league.id, season.id, roundIds]);

  const standings = season.standings || [];
  const results = roundData?.results;
  const race = results && buildPointsRace({ standings, rounds, results, top: TOP_PLAYERS });
  const hasX01 = !stats || stats.hasFailed || stats.averageByRound.rounds.length > 0;
  const hasFinals = season.podium?.length > 0;
  const membersById = new Map((league.members || []).filter(m => m.player).map(m => [m.player.id, m.player]));
  const myPlayerId = user ? [...membersById.values()].find(p => p.user_id === user.id)?.id : null;

  const totals = [
    { label: t('leagues.totalRounds'), value: rounds.filter(r => r.kind === 'round').length },
    { label: t('leagues.players'), value: standings.length },
    { label: t('leagues.totalMatches'), value: roundData?.hasFailed ? '-' : roundData?.matchCount },
    ...(hasX01 ? [{ label: t('leagues.total180s'), value: stats?.hasFailed ? '-' : stats?.total180s, isMilestone: true }] : [])
  ];

  return (
    <div className="relative mx-auto flex w-full max-w-5xl flex-col gap-8 overflow-clip p-4 text-foreground md:p-8">
      <BoardMotif />
      <SeasonHeader league={league} season={season} isManager={isManager} onRenamed={onRenamed} />

      <div className="flex flex-col gap-4">
        <Podium season={season} membersById={membersById} />
        <Card className={cn('grid gap-0 py-0', hasX01 ? 'grid-cols-4' : 'grid-cols-3')}>
          {totals.map(({ label, value, isMilestone }) => (
            <div key={label} className="flex min-w-0 flex-col gap-1 border-l px-3 py-3.5 first:border-l-0 sm:px-5">
              {value === undefined
                ? <Skeleton className="h-7 w-10" />
                : <span className={cn('font-display text-3xl font-semibold leading-none tabular-nums', isMilestone && 'text-live-solid dark:text-live')}>{value}</span>}
              <span className="truncate text-xs text-muted-foreground">{label}</span>
            </div>
          ))}
        </Card>
      </div>

      {!roundData && <Skeleton className="h-80 rounded-xl" />}
      {roundData?.hasFailed && <LoadFailed title={t('leagues.pointsRace')} />}
      {race && (
        <Section title={t('leagues.pointsRace')}>
          <Card className="gap-2 px-4 py-4 sm:px-5">
            <p className="text-xs text-muted-foreground">{t('leagues.pointsRaceHint', { count: race.series.length })}</p>
            <PointsRaceChart race={race} />
          </Card>
        </Section>
      )}

      <Section title={t('leagues.finalStandings')} note={hasFinals && t('leagues.leaguePhase')}>
        <SeasonTable standings={standings} wins={results && roundsWon(rounds, results)} myPlayerId={myPlayerId} />
      </Section>

      {hasX01 && (stats?.hasFailed
        ? <LoadFailed title={t('leagues.statistics')} />
        : (
          <Section title={t('leagues.statistics')}>
            <LeagueStatsBoards leagueStats={stats} loadingStats={!stats} />
          </Section>
        ))}

      {rounds.length > 0 && (
        <Section title={t('leagues.totalRounds')}>
          <SeasonRounds rounds={rounds} results={results} />
        </Section>
      )}
    </div>
  );
}

function Section({ title, note, children }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold tracking-tight">
        {title}
        {note && <span className="text-sm font-normal text-muted-foreground"> · {note}</span>}
      </h2>
      {children}
    </section>
  );
}

function LoadFailed({ title }) {
  const { t } = useLanguage();
  return (
    <Section title={title}>
      <p className="rounded-xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">{t('leagues.seasonPartFailed')}</p>
    </Section>
  );
}

function SeasonHeader({ league, season, isManager, onRenamed }) {
  const { t, language } = useLanguage();
  const navigate = useNavigate();
  const [isRenaming, setIsRenaming] = useState(false);
  const [name, setName] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const handleRename = async (e) => {
    e.preventDefault();
    if (isSaving || !name.trim()) return;
    setIsSaving(true);
    try {
      await leagueService.renameSeason(season.id, name.trim());
      setIsRenaming(false);
      await onRenamed();
    } catch (error) {
      console.error('Error renaming season:', error);
      toast.error(t('leagues.renameSeasonFailed'));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="relative flex flex-col gap-3">
      <Button asChild variant="ghost" size="sm" className="-ml-2 w-fit max-w-full text-muted-foreground">
        <Link to={`/league/${league.id}`}>
          <ArrowLeft />
          <span className="truncate">{league.name}</span>
        </Link>
      </Button>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <LeagueLogo src={league.logoUrl} className="size-10" />
          <div className="flex min-w-0 flex-col gap-1">
            {isRenaming ? (
              <form className="flex items-center gap-2" onSubmit={handleRename}>
                <Input value={name} maxLength={100} onChange={(e) => setName(e.target.value)} aria-label={t('leagues.seasonName')} autoFocus />
                <Button type="submit" size="icon" disabled={isSaving || !name.trim()} aria-label={t('common.save')}><Check /></Button>
                <Button type="button" size="icon" variant="ghost" onClick={() => setIsRenaming(false)} aria-label={t('common.cancel')}><X /></Button>
              </form>
            ) : (
              <div className="flex min-w-0 items-center gap-1">
                <h1 className="min-w-0 text-2xl font-semibold tracking-tight wrap-break-word">{season.name}</h1>
                {isManager && (
                  <Button variant="ghost" size="icon-sm" className="text-muted-foreground" onClick={() => { setName(season.name); setIsRenaming(true); }} aria-label={t('leagues.renameSeason')} title={t('leagues.renameSeason')}>
                    <Pencil />
                  </Button>
                )}
              </div>
            )}
            <span className="text-sm text-muted-foreground">{formatSeasonDates(season, language)}</span>
          </div>
        </div>
        {league.seasons.length > 1 && (
          <Select value={season.id} onValueChange={(id) => navigate(`/league/${league.id}/season/${id}`, { replace: true })}>
            <SelectTrigger size="sm" className="w-full sm:w-56" aria-label={t('leagues.pastSeasons')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {league.seasons.map(s => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
            </SelectContent>
          </Select>
        )}
      </div>
    </div>
  );
}

// Places 1-3: from the Finals when one was played (a shared 3rd without a
// bronze match), otherwise from the table, with points.
function Podium({ season, membersById }) {
  const { t } = useLanguage();
  const hasFinals = season.podium?.length > 0;
  const places = (hasFinals ? season.podium : season.standings || []).filter(row => row.rank <= 3);
  const bWinner = season.b_podium?.[0];
  const wWinner = season.w_podium?.[0];
  if (!places.length) return null;
  return (
    <Card className="gap-0 py-0">
      {/* Read first to last; shown with the champion in the middle. */}
      <ol className="flex items-end justify-center px-2 py-5 sm:gap-6 sm:px-6">
        {places.map(row => {
          const isChampion = row.rank === 1;
          return (
            <li
              key={row.player_id}
              className={cn('flex min-w-0 max-w-44 flex-1 flex-col items-center gap-1.5 px-1 text-center', isChampion ? 'order-2' : row.rank === 2 ? 'order-1' : 'order-3')}
            >
              {isChampion && <Crown className="size-5 text-amber-500" aria-hidden="true" />}
              <span className="relative mb-1.5">
                <Avatar className={isChampion ? 'size-16 ring-2 ring-amber-400' : 'size-12'}>
                  <AvatarImage src={membersById.get(row.player_id)?.avatar_url || undefined} alt="" />
                  <AvatarFallback className={cn('font-medium text-foreground', isChampion && 'text-lg')}>{initials(row.name)}</AvatarFallback>
                </Avatar>
                <RankMedal rank={row.rank} className="absolute -bottom-2 left-1/2 size-5 -translate-x-1/2 text-xs ring-2 ring-card" />
              </span>
              {/* Two lines on a phone rather than a cut-off name. */}
              <PlayerLink player={{ id: row.player_id, name: row.name }} className={cn('line-clamp-2 max-w-full leading-tight wrap-break-word', isChampion ? 'font-semibold sm:text-base' : 'text-sm')} />
              {!hasFinals && (
                <span className={cn('font-display font-semibold leading-none tabular-nums', isChampion ? 'text-3xl' : 'text-2xl')}>
                  {row.points}<span className="sr-only"> {t('leagues.points')}</span>
                </span>
              )}
              {isChampion && <span className="text-xs text-muted-foreground">{t('leagues.leagueChampion')}</span>}
            </li>
          );
        })}
      </ol>
      {bWinner && (
        <p className="flex items-center justify-center gap-1.5 border-t px-4 py-2.5 text-sm text-muted-foreground">
          <Medal className="size-4" />
          {t('leagues.bFinalWinner')}:
          <PlayerLink player={{ id: bWinner.player_id, name: bWinner.name }} />
        </p>
      )}
      {wWinner && (
        <p className="flex items-center justify-center gap-1.5 border-t px-4 py-2.5 text-sm text-muted-foreground">
          <Crown className="size-4 text-violet-500" />
          {t('leagues.womensChampion')}:
          <PlayerLink player={{ id: wWinner.player_id, name: wWinner.name }} />
        </p>
      )}
    </Card>
  );
}

function ShowAllButton({ isOpen, label, onToggle }) {
  const { t } = useLanguage();
  return (
    <Button variant="ghost" className="h-11 w-full rounded-none border-t text-muted-foreground" aria-expanded={isOpen} onClick={onToggle}>
      {isOpen ? t('leagues.showLess') : label}
      <ChevronDown className={cn(isOpen && 'rotate-180')} />
    </Button>
  );
}

// The frozen final table. `wins`: Map playerId -> rounds won, undefined while loading.
function SeasonTable({ standings, wins, myPlayerId }) {
  const { t } = useLanguage();
  const [isOpen, setIsOpen] = useState(false);
  if (!standings.length) return <EmptyState icon={Trophy} title={t('leagues.noResultsYet')} />;
  const rows = isOpen ? standings : standings.filter((row, i) => i < TOP_PLAYERS || row.player_id === myPlayerId);
  return (
    <Card className="gap-0 overflow-hidden py-0">
      <Table className="max-sm:[&_td]:px-1.5 max-sm:[&_th]:px-1.5">
        <TableHeader>
          <TableRow>
            <TableHead className="w-10 text-center">#</TableHead>
            <TableHead>{t('leagues.player')}</TableHead>
            <TableHead className="text-right">{t('leagues.points')}</TableHead>
            <TableHead className="hidden text-right sm:table-cell">{t('leagues.totalRounds')}</TableHead>
            <TableHead className="hidden text-right sm:table-cell">{t('leagues.roundsWon')}</TableHead>
            <TableHead className="text-right">{t('leagues.legs')}</TableHead>
            <TableHead className="text-right" title={t('common.legWinPctTitle')}>{t('common.legWinPct')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map(row => {
            const isMe = row.player_id === myPlayerId;
            return (
              <TableRow key={row.player_id} className={cn(isMe && 'bg-primary/5 hover:bg-primary/10')}>
                <TableCell className="text-center"><RankMedal rank={row.rank} className={cn(row.rank > 3 && 'font-display text-lg font-semibold')} /></TableCell>
                <TableCell className="max-w-34 truncate sm:max-w-none">
                  <PlayerLink player={{ id: row.player_id, name: row.name }} />
                  {isMe && <span className="text-xs text-muted-foreground"> ({t('leagues.you')})</span>}
                </TableCell>
                <TableCell className="text-right font-display text-lg font-semibold tabular-nums">{row.points}</TableCell>
                <TableCell className="hidden text-right tabular-nums sm:table-cell">{row.played}</TableCell>
                <TableCell className="hidden text-right tabular-nums sm:table-cell">{wins ? wins.get(row.player_id) || 0 : '-'}</TableCell>
                <TableCell className="text-right tabular-nums">{row.legs_won}:{row.legs_lost}</TableCell>
                <TableCell className="text-right tabular-nums">{winPercent(row.legs_won, row.legs_lost)}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      {standings.length > TOP_PLAYERS && (
        <ShowAllButton isOpen={isOpen} label={t('leagues.showAllPlayers', { count: standings.length })} onToggle={() => setIsOpen(!isOpen)} />
      )}
    </Card>
  );
}

function SeasonRounds({ rounds, results }) {
  const { t, language } = useLanguage();
  const [isOpen, setIsOpen] = useState(false);
  const newestFirst = [...rounds].reverse();
  const winnerIds = roundWinners(results || []);
  const winnerOf = (round) => results?.find(r => r.tournament_id === round.id && r.player_id === winnerIds.get(round.id))?.player;
  return (
    <Card className="gap-0 overflow-hidden py-0">
      <ol className="divide-y">
        {(isOpen ? newestFirst : newestFirst.slice(0, LAST_ROUNDS)).map(round => {
          const winner = winnerOf(round);
          return (
            <li key={round.id}>
              <Link to={`/tournament/${round.id}`} className="flex items-center gap-3 px-4 py-3 outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
                <span className="w-7 shrink-0 text-center font-display text-xl font-semibold text-primary tabular-nums" aria-hidden="true">
                  {round.number ?? t(FINAL_KINDS[round.kind].letter)}
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-medium">{round.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {round.number && `${t('leagues.roundNumber', { number: round.number })} · `}
                    {new Date(round.date).toLocaleDateString(language === 'sk' ? 'sk-SK' : 'en-GB')}
                  </span>
                </span>
                {round.kind !== 'round' && <FinalsNightBadge kind={round.kind} className="hidden sm:inline-flex" />}
                {winner && (
                  <span className="flex min-w-0 max-w-[45%] items-center gap-1.5 text-sm">
                    <Crown className="size-4 shrink-0 text-amber-500" aria-hidden="true" />
                    <span className="sr-only">{t('leagues.roundWinner')}: </span>
                    <span className="truncate">{winner.name}</span>
                  </span>
                )}
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </Link>
            </li>
          );
        })}
      </ol>
      {rounds.length > LAST_ROUNDS && (
        <ShowAllButton isOpen={isOpen} label={t('leagues.showAllRounds', { count: rounds.length })} onToggle={() => setIsOpen(!isOpen)} />
      )}
    </Card>
  );
}
