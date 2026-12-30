import React, { useEffect, useState } from 'react';
import { ArrowRight, CopyPlus, Plus } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { AttendanceCard, DashboardRow, RecordsStrip, TableCard } from './DashboardPanels';
import { LiveRoundCard, NextStep, PodiumCard } from './LeadCards';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { leagueService } from '../../services/leagueService';
import { cloneTournamentPath } from '../../utils/cloneTournament';
import { attendance, seasonRecords, sortForDashboard, tonight } from '../../utils/dashboard';
import { currentSeasonName } from '../../utils/leagueSeason';
import { formatShortDate, formatTime } from '../../utils/roundSchedule';
import { pluralSuffix } from '@/lib/practiceGames';

// The round decided most recently: the Finals once they are played, they crown the season.
const lastDecided = (rounds) => rounds.find(r => r.kind === 'main')
  ?? [...rounds].sort((a, b) => new Date(b.date) - new Date(a.date))[0];

// What the manager most likely does next: the open round, the first round of a
// new season, the end of a finished one, or a copy of the last round.
function LeagueNextStep({ league, overview, openRound }) {
  const { t, language } = useLanguage();
  const lastRound = overview.rounds.filter(r => r.kind === 'round').at(-1);
  if (openRound) {
    const count = openRound.playerCount ?? 0;
    return (
      <NextStep
        title={openRound.name}
        hint={[
          openRound.startsAt && `${formatShortDate(openRound.startsAt, language)} ${t('tournaments.atTime', { time: formatTime(openRound.startsAt, language) })}`,
          t(`common.playersCount${pluralSuffix(count)}`, { count }),
        ].filter(Boolean).join(' · ')}
        action={t('tournaments.view')}
        icon={ArrowRight}
        to={`/tournament/${openRound.id}`}
      />
    );
  }
  if (overview.season || overview.rounds.length === 0) {
    return (
      <NextStep
        title={currentSeasonName(league, t)}
        hint={t('dashboard.seasonWithoutRounds')}
        action={t('dashboard.createFirstRound')}
        icon={Plus}
        to={`/create-tournament?leagueId=${league.id}`}
        isPrimary
      />
    );
  }
  if (overview.rounds.some(r => r.kind === 'main') || !lastRound) {
    return <NextStep title={t('dashboard.finalsPlayed')} hint={t('dashboard.finalsPlayedHint')} action={t('dashboard.openLeague')} icon={ArrowRight} to={`/league/${league.id}`} />;
  }
  return <NextStep title={t('leagues.nextRound')} hint={t('dashboard.sameSettings')} action={t('tournaments.nextRound')} icon={CopyPlus} to={cloneTournamentPath(lastRound.id, league.id)} />;
}

// One league: tonight's boards or the last podium, table, records and attendance.
// Render with key={league.id}: another league starts from its own empty state.
export function LeagueOverview({ league, tournaments, myTournamentsSection }) {
  const { t, language } = useLanguage();
  const [overview, setOverview] = useState(null); // getLeagueOverview | { hasFailed: true }
  const [stats, setStats] = useState(null); // getLeagueStatistics | { hasFailed: true }
  const rounds = tournaments.filter(tour => tour.leagueId === league.id);
  // A finished, deleted or new round changes everything below, so load it again.
  const roundsKey = rounds.map(r => `${r.id}:${r.status}`).sort().join(',');

  useEffect(() => {
    let isStale = false;
    const load = async () => {
      let next;
      try {
        next = await leagueService.getLeagueOverview(league.id);
        if (isStale) return;
        setOverview(next);
      } catch (error) {
        console.error('Error loading league overview:', error);
        if (!isStale) setOverview({ hasFailed: true });
        return;
      }
      // Reads every match of the season, so the rest does not wait for it.
      try {
        const seasonStats = await leagueService.getLeagueStatistics(league.id, next.season?.id);
        if (!isStale) setStats(seasonStats);
      } catch {
        if (!isStale) setStats({ hasFailed: true }); // logged by the service
      }
    };
    load();
    return () => { isStale = true; };
  }, [league.id, roundsKey]);

  const live = tonight(rounds).map(tour => <LiveRoundCard key={tour.id} tournament={tour} logoUrl={league.logoUrl} />);
  const lead = (card) => (live.length > 0 ? <div className="grid gap-4">{live}</div> : card);

  if (!overview || overview.hasFailed) {
    return (
      <>
        <DashboardRow left={lead(overview ? null : <Skeleton className="h-72 rounded-xl" />)} right={overview ? null : <Skeleton className="h-72 rounded-xl" />} />
        {overview && <Card className="px-4 py-6 text-center text-sm text-muted-foreground" role="status">{t('leagues.seasonPartFailed')}</Card>}
        <DashboardRow left={myTournamentsSection} />
      </>
    );
  }

  const { season, results, table, avatarById, matchCount } = overview;
  const seasonName = season?.name ?? currentSeasonName(league, t);
  const leaguePath = `/league/${league.id}`;
  const seasonPath = season ? `${leaguePath}/season/${season.id}` : leaguePath;
  const normalRounds = overview.rounds.filter(r => r.kind === 'round');
  const roundsLabel = t(`common.roundsCount${pluralSuffix(normalRounds.length)}`, { count: normalRounds.length });
  const played = overview.rounds.length;
  const countById = new Map(rounds.map(r => [r.id, r.playerCount ?? 0]));
  const attendanceData = attendance(normalRounds, countById);
  const last = lastDecided(overview.rounds);
  const openRound = sortForDashboard(rounds.filter(r => r.status === 'open_for_registration'))[0];
  const nextStep = <LeagueNextStep league={league} overview={overview} openRound={openRound} />;

  return (
    <>
      <DashboardRow
        left={lead(
          <PodiumCard
            logoUrl={league.logoUrl}
            title={!last ? league.name : last.kind === 'main' ? t('dashboard.seasonFinal', { season: seasonName }) : last.name}
            to={last ? `/tournament/${last.id}` : leaguePath}
            subtitle={last && `${league.name} · ${formatShortDate(last.date, language)}`}
            places={!last ? [] : results
              .filter(r => r.tournament_id === last.id && r.placement >= 1 && r.placement <= 3)
              .map(r => ({ place: r.placement, id: r.player_id, name: r.player?.name, avatarUrl: avatarById.get(r.player_id) }))}
          >
            {nextStep}
          </PodiumCard>
        )}
        right={table.length > 0 && played > 0 && (
          <TableCard rows={table} avatarById={avatarById} subtitle={`${seasonName} · ${season ? t('dashboard.finalOrder') : roundsLabel}`} to={seasonPath} />
        )}
      />
      {played > 0 && !stats?.hasFailed && (
        <RecordsStrip
          records={stats && seasonRecords(stats, matchCount)}
          avatarById={avatarById}
          labels180s={t('dashboard.season180s')}
          matchesHint={t(`common.tournamentsCount${pluralSuffix(played)}`, { count: played })}
        />
      )}
      <DashboardRow
        left={myTournamentsSection}
        right={attendanceData && <AttendanceCard data={attendanceData} title={t('dashboard.playersPerRound')} subtitle={`${seasonName} · ${roundsLabel}`} />}
      />
    </>
  );
}
