import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Trophy, ArrowRight, UserCheck } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { useAuth } from '../contexts/AuthContext';
import { useAdmin } from '../contexts/AdminContext';
import { useTournament } from '../contexts/TournamentContext';
import { useLeague } from '../contexts/LeagueContext';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { PlayerHome } from './PlayerHome';
import { SetupChecklist } from './SetupChecklist';
import { LeagueOverview } from './dashboard/LeagueOverview';
import { LeagueSwitcher } from './dashboard/LeagueSwitcher';
import { TournamentsOverview } from './dashboard/TournamentsOverview';
import { LoadingState } from './shared/LoadingState';
import { EmptyState } from './shared/EmptyState';
import { SubscriptionCard } from './shared/SubscriptionCard';
import { SubscriptionNotice } from './shared/SubscriptionNotice';
import { TournamentCard } from './tournament/TournamentCard';
import { useSubscriptionStatus } from '../hooks/useSubscriptionStatus';
import { supabase } from '../lib/supabase';
import { hasLeagueView, initialLeagueId, sortForDashboard, tonight } from '../utils/dashboard';
import { getUserDisplayName } from '../utils/userDisplayName';
import { pluralSuffix } from '@/lib/practiceGames';

const SHOWN_TOURNAMENTS = 4;

// Registration requests waiting in the manager's open tournaments; they are
// handled in the Manager Panel. A count-only query, so it stays cheap.
function PendingRequestsNotice({ tournamentIds, onOpen, t }) {
  const [count, setCount] = useState(0);
  const idsKey = tournamentIds.join(',');

  useEffect(() => {
    if (!idsKey) { setCount(0); return undefined; }
    let cancelled = false;
    supabase
      .from('tournament_registrations')
      .select('id', { count: 'exact', head: true })
      .in('tournament_id', idsKey.split(','))
      .eq('status', 'pending')
      .then(({ count: n, error }) => {
        if (cancelled) return;
        if (error) console.error('Error counting registration requests:', error);
        setCount(n || 0);
      });
    return () => { cancelled = true; };
  }, [idsKey]);

  if (count === 0) return null;
  return (
    <Alert role="status">
      <UserCheck />
      <AlertTitle>{t('dashboard.pendingRequests', { count })}</AlertTitle>
      <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
        <span>{t('dashboard.pendingRequestsHint')}</span>
        <Button size="sm" onClick={onOpen}>
          {t('dashboard.pendingRequestsAction')}
          <ArrowRight />
        </Button>
      </AlertDescription>
    </Alert>
  );
}

// The next and latest of the organizer's own tournaments, from every league.
// `onTop` ones have a live card above already.
function MyTournaments({ tournaments, onTop, leagues, hasSeveralLeagues, onCreate }) {
  const { t } = useLanguage();
  if (tournaments.length === 0) {
    return (
      <EmptyState icon={Trophy} title={t('dashboard.noMyTournaments')} description={t('dashboard.createFirstTournament')}>
        {onCreate && (
          <Button onClick={onCreate}>
            <Plus />
            {t('tournaments.create')}
          </Button>
        )}
      </EmptyState>
    );
  }
  const shown = sortForDashboard(tournaments.filter(tr => !onTop.includes(tr))).slice(0, SHOWN_TOURNAMENTS);
  return (
    <section className="flex flex-col gap-2">
      <div className="flex min-h-8 items-center gap-2">
        <h2 className="text-base font-semibold">{t('dashboard.myTournaments')}</h2>
        {hasSeveralLeagues && <span className="truncate text-[0.8125rem] text-muted-foreground">{t('dashboard.fromAllLeagues')}</span>}
        <Button asChild variant="ghost" size="sm" className="-mr-2 ml-auto text-muted-foreground">
          <Link to="/tournaments?filter=mine">
            {t('dashboard.allTournaments', { count: tournaments.length })}
            <ArrowRight />
          </Link>
        </Button>
      </div>
      {/* Three are enough on a phone. */}
      <div className="grid gap-3 max-sm:*:nth-4:hidden sm:grid-cols-2">
        {shown.map(tournament => (
          <TournamentCard
            key={tournament.id}
            tournament={tournament}
            league={leagues.find(l => l.id === tournament.leagueId)}
            showStatus={tournament.status === 'open_for_registration'}
            headingLevel="h3"
          />
        ))}
      </div>
    </section>
  );
}

export function Dashboard({ onCreateTournament, onCreateLeague, onNavigate }) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const { isAdmin, canManage, canCreateTournaments } = useAdmin();
  const { tournaments, loading: isLoadingTournaments } = useTournament();
  const { leagues, loading: isLoadingLeagues } = useLeague();
  const [pickedLeagueId, setPickedLeagueId] = useState(null);
  // Moved here from the Manager Panel's former Overview tab (admins need none).
  const subscriptionStatuses = useSubscriptionStatus(Boolean(user && canManage && !isAdmin));

  if (!(user && canManage)) return <PlayerHome onNavigate={onNavigate} />;
  // Before the first load the lists are empty: show no "nothing here yet" states or setup guide.
  if (isLoadingTournaments || isLoadingLeagues) return <LoadingState text={t('common.loading')} />;

  const myTournaments = tournaments.filter(tr => tr.userId === user.id);
  const myLeagues = leagues.filter(l => l.createdBy === user.id || (l.managerIds && l.managerIds.includes(user.id)));
  const displayName = getUserDisplayName(user) || user?.email?.split('@')[0] || t('common.roleManager');
  // Open tournaments whose requests this manager handles: own, or in a league they (co-)manage.
  const myLeagueIds = new Set(myLeagues.map(l => l.id));
  const openTournamentIds = tournaments
    .filter(tr => tr.status === 'open_for_registration' && (tr.userId === user.id || myLeagueIds.has(tr.leagueId)))
    .map(tr => tr.id);

  const showsLeague = hasLeagueView(myLeagues, tournaments, myTournaments);
  const league = showsLeague
    ? myLeagues.find(l => l.id === (pickedLeagueId ?? initialLeagueId(myLeagues, tournaments))) ?? myLeagues[0]
    : null;
  // Kept from here on: a match ending somewhere must not switch the open league.
  if (league && pickedLeagueId === null) setPickedLeagueId(league.id);
  const countOf = (key, n) => t(`common.${key}${pluralSuffix(n)}`, { count: n });
  const myTournamentsSection = (
    <MyTournaments
      tournaments={myTournaments}
      onTop={tonight(league ? tournaments.filter(tr => tr.leagueId === league.id) : myTournaments)}
      leagues={leagues}
      hasSeveralLeagues={myLeagues.length > 1}
      onCreate={canCreateTournaments ? onCreateTournament : undefined}
    />
  );

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 p-4 text-foreground md:p-8">
      <div className="mb-1 flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">{t('dashboard.welcomeManager', { name: displayName })}</h1>
          <p className="text-sm text-muted-foreground">
            {[myLeagues.length > 0 && countOf('leaguesCount', myLeagues.length), countOf('tournamentsCount', myTournaments.length)].filter(Boolean).join(' · ')}
          </p>
        </div>
        {canCreateTournaments && (
          <div className="flex flex-wrap gap-2 max-sm:w-full max-sm:*:flex-1">
            <Button onClick={onCreateTournament}>
              <Plus />
              {t('tournaments.create')}
            </Button>
            <Button variant="outline" onClick={onCreateLeague}>
              <Plus />
              {t('leagues.createLeague')}
            </Button>
          </div>
        )}
      </div>

      {!isAdmin && <SubscriptionNotice statuses={subscriptionStatuses} />}

      <SetupChecklist />

      <PendingRequestsNotice tournamentIds={openTournamentIds} onOpen={() => onNavigate('/manager')} t={t} />

      {league && myLeagues.length > 1 && (
        <LeagueSwitcher leagues={myLeagues} tournaments={tournaments} selectedId={league.id} onSelect={setPickedLeagueId} />
      )}

      {league
        ? <LeagueOverview key={league.id} league={league} tournaments={tournaments} myTournamentsSection={myTournamentsSection} />
        : <TournamentsOverview tournaments={myTournaments} myTournamentsSection={myTournamentsSection} />}

      {!isAdmin && <SubscriptionCard statuses={subscriptionStatuses} />}
    </div>
  );
}
