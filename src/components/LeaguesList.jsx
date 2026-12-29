import React, { useState } from 'react';
import { Plus, Crown, Search } from 'lucide-react';
import { useLeague } from '../contexts/LeagueContext';
import { useAdmin } from '../contexts/AdminContext';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { CardGridSkeleton } from './shared/LoadingState';
import { EmptyState } from './shared/EmptyState';
import { LeagueCard } from './league/LeagueCard';
import { pluralSuffix } from '@/lib/practiceGames';
import { matchesSearch } from '../utils/searchText';

const EMPTY_FILTER_TITLE = {
  active: 'leagues.noActiveLeagues',
  completed: 'leagues.noCompletedLeagues',
  archived: 'leagues.noArchivedLeagues',
  mine: 'leagues.noMyLeagues',
};

export function LeaguesList({ onCreateLeague }) {
  const { t } = useLanguage();
  const countOf = (key, n) => t(`common.${key}${pluralSuffix(n)}`, { count: n });
  const { user } = useAuth();
  const { canCreateTournaments } = useAdmin();
  const { leagues, loading } = useLeague();
  const [filter, setFilter] = useState('all'); // 'all', 'active', 'completed', 'archived', 'mine'
  const [search, setSearch] = useState('');

  const canCreate = Boolean(user && canCreateTournaments);
  const isMyLeague = (league) => Boolean(user && (
    league.createdBy === user.id || (league.managerIds && league.managerIds.includes(user.id))
  ));

  const matchesFilter = (key, league) => {
    if (key === 'all') return true;
    if (key === 'mine') return isMyLeague(league);
    return league.status === key;
  };

  const isSearching = search.trim() !== '';
  const foundLeagues = leagues.filter(l => matchesSearch(l.name, search));

  const filters = [
    { key: 'all', label: t('tournaments.all') },
    { key: 'active', label: t('common.active') },
    { key: 'completed', label: t('leagues.filterCompleted') },
    { key: 'archived', label: t('common.archived') },
    ...(canCreate ? [{ key: 'mine', label: t('leagues.myLeagues') }] : []),
  ].map(f => ({
    ...f,
    total: leagues.filter(l => matchesFilter(f.key, l)).length,
    count: foundLeagues.filter(l => matchesFilter(f.key, l)).length,
  }));
  // A tab that narrows nothing (none, or the same as All) is noise; the one in use always stays.
  // Judged on all leagues, not the found ones, so tabs don't come and go while typing.
  const shownFilters = filters.filter(f => f.key === 'all' || f.key === filter || (f.total > 0 && f.total < leagues.length));
  const showTabs = shownFilters.length > 1;
  const ResultsPanel = showTabs ? TabsContent : React.Fragment;

  const filteredLeagues = foundLeagues.filter(l => matchesFilter(filter, l));

  const groups = [
    { key: 'active', label: t('common.active'), items: filteredLeagues.filter(l => l.status === 'active') },
    { key: 'completed', label: t('leagues.filterCompleted'), items: filteredLeagues.filter(l => l.status === 'completed') },
    { key: 'archived', label: t('common.archived'), items: filteredLeagues.filter(l => l.status !== 'active' && l.status !== 'completed') },
  ].filter(g => g.items.length > 0);
  // The headings are the only place a card's status shows: skip them when the
  // open tab already says it, or when every league is simply active.
  const showSections = (filter === 'all' || filter === 'mine') && groups.some(g => g.key !== 'active');

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 p-4 text-foreground md:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">{t('leagues.title')}</h1>
          {!loading && (
            <p className="text-sm text-muted-foreground">{countOf('leaguesCount', leagues.length)}</p>
          )}
        </div>
        {canCreate && (
          <Button onClick={onCreateLeague}>
            <Plus />
            {t('leagues.createLeague')}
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
          {leagues.length > 0 && (
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input
                type="search"
                className="pl-8"
                placeholder={t('leagues.searchPlaceholder')}
                aria-label={t('leagues.searchPlaceholder')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          )}
        </div>

      {/* Without tabs there is nothing to label the panel, so the results stand alone. */}
      <ResultsPanel {...(showTabs ? { value: filter, tabIndex: -1 } : {})}>
      {loading ? (
        <CardGridSkeleton label={t('leagues.loadingLeagues')} />
      ) : filteredLeagues.length === 0 && isSearching ? (
        <EmptyState icon={Search} title={t('leagues.noSearchResults')} />
      ) : filteredLeagues.length === 0 ? (
        <EmptyState
          icon={Crown}
          title={t(EMPTY_FILTER_TITLE[filter] ?? 'leagues.noLeaguesFound')}
          description={filter === 'all'
            ? t(canCreate ? 'leagues.createFirstLeagueHint' : 'leagues.noLeaguesYetHint')
            : undefined}
        >
          {filter === 'all' && canCreate && (
            <Button onClick={onCreateLeague}>
              <Plus />
              {t('leagues.createLeague')}
            </Button>
          )}
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-6">
          {groups.map(group => (
            <section key={group.key} className="flex flex-col gap-3">
              {showSections && (
                <h2 className="flex items-baseline gap-2 text-sm font-semibold">
                  {group.label}
                  <span className="font-normal text-muted-foreground tabular-nums">{group.items.length}</span>
                </h2>
              )}
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {group.items.map(league => (
                  <LeagueCard key={league.id} league={league} headingLevel={showSections ? 'h3' : 'h2'} />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
      </ResultsPanel>
      </Tabs>
    </div>
  );
}
