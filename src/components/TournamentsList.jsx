import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Trophy, ArrowDownUp } from 'lucide-react';
import { useAdmin } from '../contexts/AdminContext';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useLeague } from '../contexts/LeagueContext';
import { useTournament } from '../contexts/TournamentContext';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { CardGridSkeleton } from './shared/LoadingState';
import { EmptyState } from './shared/EmptyState';
import { TournamentCard } from './tournament/TournamentCard';
import { tournamentService } from '../services/tournamentService';
import { isTournamentRunning } from '../utils/tournamentStatus';
import { latestFirst, upcomingFirst } from '../utils/roundSchedule';
import { pluralSuffix } from '@/lib/practiceGames';
import { toast } from 'sonner';
import { confirmDialog } from '../lib/confirmDialog';

const EMPTY_FILTER_TITLE = {
  registration: 'tournaments.noRegistrationTournaments',
  active: 'tournaments.noInProgressTournaments',
  completed: 'tournaments.noCompletedTournaments',
  playing: 'tournaments.noPlayedTournaments',
  mine: 'tournaments.noMyTournaments',
};

const matchesFilter = (filter, tournament, isMine, playedIds) => {
  if (filter === 'playing') return playedIds.includes(tournament.id);
  if (filter === 'mine') return isMine(tournament);
  if (filter === 'registration') return tournament.status === 'open_for_registration';
  if (filter === 'active') return isTournamentRunning(tournament.status);
  if (filter === 'completed') return tournament.status === 'completed';
  return true;
};

export function TournamentsList({ tournaments, onCreateTournament, onDeleteTournament }) {
  const { t } = useLanguage();
  const countOf = (key, n) => t(`common.${key}${pluralSuffix(n)}`, { count: n });
  const { user } = useAuth();
  const [searchParams] = useSearchParams(); // ?filter=mine: "All" on the dashboard
  const [filter, setFilter] = useState(searchParams.get('filter') === 'mine' ? 'mine' : 'all'); // 'all', 'registration', 'active', 'completed', 'playing', 'mine'
  const [sortBy, setSortBy] = useState('updated'); // 'updated' (suggested order), 'created', 'name'
  const [leagueFilter, setLeagueFilter] = useState('all'); // 'all' or a league id
  const { isAdmin, canCreateTournaments } = useAdmin();
  const { leagues } = useLeague();
  const { loading: tournamentsLoading } = useTournament();
  const [playedIds, setPlayedIds] = useState([]); // tournaments the signed-in player is entered in
  const userId = user?.id;
  useEffect(() => {
    setPlayedIds([]);
    if (!userId) return undefined;
    let cancelled = false;
    tournamentService.getPlayedTournamentIds(userId).then(ids => { if (!cancelled) setPlayedIds(ids); });
    return () => { cancelled = true; };
  }, [userId]);
  const isLoading = tournamentsLoading && tournaments.length === 0;

  const canCreate = Boolean(user && canCreateTournaments);
  const isMine = (tournament) => Boolean(user && tournament.userId && user.id === tournament.userId);

  // Only leagues that actually have rounds in this list
  const leaguesInList = leagues.filter(l => tournaments.some(x => x.leagueId === l.id));
  const inLeague = leagueFilter === 'all' ? tournaments : tournaments.filter(x => x.leagueId === leagueFilter);

  const filters = [
    { key: 'all', label: t('tournaments.all') },
    { key: 'registration', label: t('tournaments.statusOpenForRegistration') },
    { key: 'active', label: t('tournaments.filterInProgress') },
    { key: 'completed', label: t('tournaments.filterCompleted') },
    { key: 'playing', label: t('tournaments.playing') },
    ...(canCreate ? [{ key: 'mine', label: t('tournaments.myTournaments') }] : []),
  ].map(f => ({ ...f, count: inLeague.filter(x => matchesFilter(f.key, x, isMine, playedIds)).length }));
  // A tab that narrows nothing (none, or the same as All) is noise; the one in use always stays.
  const shownFilters = filters.filter(f => f.key === 'all' || f.key === filter || (f.count > 0 && f.count < inLeague.length));
  const showTabs = shownFilters.length > 1;

  const filteredTournaments = inLeague.filter(x => matchesFilter(filter, x, isMine, playedIds));

  const sortedTournaments = [...filteredTournaments].sort((a, b) => {
    switch (sortBy) {
      case 'created':
        return new Date(b.createdAt) - new Date(a.createdAt);
      case 'name':
        return a.name.localeCompare(b.name);
      case 'updated':
      default:
        return new Date(b.updatedAt) - new Date(a.updatedAt);
    }
  });
  // Suggested order: rounds being played now, then planned rounds (soonest first), then finished ones (latest first).
  const byDefault = upcomingFirst(sortedTournaments);
  const isOpen = (x) => x.status === 'open_for_registration';
  const groups = [
    { key: 'active', label: t('tournaments.filterInProgress'), items: byDefault.filter(x => isTournamentRunning(x.status)) },
    { key: 'registration', label: t('tournaments.statusOpenForRegistration'), items: byDefault.filter(isOpen) },
    { key: 'completed', label: t('tournaments.filterCompleted'), items: latestFirst(byDefault.filter(x => !isTournamentRunning(x.status) && !isOpen(x))) },
  ].filter(g => g.items.length > 0);
  const showSections = sortBy === 'updated' && groups.length > 1;
  const sections = sortBy === 'updated' ? groups : [{ key: 'all', items: sortedTournaments }];
  // Neither a heading nor the open tab says the status: the cards do.
  const showStatus = !showSections && (filter === 'all' || filter === 'playing' || filter === 'mine');

  const handleDelete = async (tournament) => {
    if (!(await confirmDialog(t('management.confirmDeleteTournament', { name: tournament.name }), { destructive: true }))) return;
    Promise.resolve(onDeleteTournament(tournament.id)).catch(() => {
      toast.error(t('management.failedToDeleteTournament'));
    });
  };

  const results = (
    <div className="flex flex-col gap-6">
      {isLoading && <CardGridSkeleton label={t('tournaments.loadingTournaments')} />}

      {filteredTournaments.length > 0 && (
        sections.map(section => (
          <section key={section.key} className="flex flex-col gap-3">
            {showSections && (
              <h2 className="flex items-baseline gap-2 text-sm font-semibold">
                {section.label}
                <span className="font-normal text-muted-foreground tabular-nums">{section.items.length}</span>
              </h2>
            )}
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {section.items.map(tournament => (
                <TournamentCard
                  key={tournament.id}
                  tournament={tournament}
                  league={leagues.find(l => l.id === tournament.leagueId)}
                  showStatus={showStatus}
                  headingLevel={showSections ? 'h3' : 'h2'}
                  onDelete={isAdmin || isMine(tournament) ? () => handleDelete(tournament) : undefined}
                />
              ))}
            </div>
          </section>
        ))
      )}

      {!isLoading && filteredTournaments.length === 0 && (
        <EmptyState
          icon={Trophy}
          title={t(EMPTY_FILTER_TITLE[filter] ?? 'tournaments.noTournamentsFound')}
          description={filter === 'all'
            ? t(canCreate ? 'tournaments.createFirstToGetStarted' : 'tournaments.noTournamentsYetHint')
            : undefined}
        >
          {filter === 'all' && canCreate && (
            <Button onClick={onCreateTournament}>
              <Plus />
              {t('tournaments.create')}
            </Button>
          )}
        </EmptyState>
      )}
    </div>
  );

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 p-4 text-foreground md:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">{t('tournaments.title')}</h1>
          <p className="text-sm text-muted-foreground">
            {countOf('tournamentsCount', tournaments.length)}
          </p>
        </div>
        {canCreate && (
          <Button onClick={onCreateTournament}>
            <Plus />
            {t('tournaments.create')}
          </Button>
        )}
      </div>

      {/* The filter tabs control the results below (TabsContent), so their aria-controls resolve. */}
      <Tabs value={filter} onValueChange={setFilter} className="gap-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {showTabs && (
            <TabsList aria-label={t('common.filterByStatus')}>
              {shownFilters.map(f => (
                <TabsTrigger key={f.key} value={f.key}>
                  {f.label}{' '}
                  <span className="text-muted-foreground tabular-nums">{f.count}</span>
                </TabsTrigger>
              ))}
            </TabsList>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {leaguesInList.length > 0 && (
              <Select value={leagueFilter} onValueChange={setLeagueFilter}>
                <SelectTrigger className="w-44" aria-label={t('tournaments.filterByLeague')}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t('tournaments.allLeagues')}</SelectItem>
                  {leaguesInList.map(l => (
                    <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <Select value={sortBy} onValueChange={setSortBy}>
              <SelectTrigger aria-label={t('tournaments.sortBy')}>
                <ArrowDownUp className="text-muted-foreground" aria-hidden="true" />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="updated">{t('tournaments.sortSuggested')}</SelectItem>
                <SelectItem value="created">{t('tournaments.sortNewest')}</SelectItem>
                <SelectItem value="name">{t('tournaments.sortByName')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {showTabs ? <TabsContent value={filter} tabIndex={-1}>{results}</TabsContent> : results}
      </Tabs>
    </div>
  );
}
