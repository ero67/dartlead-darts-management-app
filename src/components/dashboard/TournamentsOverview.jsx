import React, { useEffect, useMemo, useState } from 'react';
import { CopyPlus } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { AttendanceCard, DashboardRow, MostWinsCard, RecordsStrip } from './DashboardPanels';
import { LiveRoundCard, NextStep, PodiumCard } from './LeadCards';
import { Skeleton } from '@/components/ui/skeleton';
import { tournamentService } from '../../services/tournamentService';
import { mergeBracketRounds } from '../../utils/bracketView';
import { cloneTournamentPath } from '../../utils/cloneTournament';
import { attendance, mostWins, tonight, tournamentRecords } from '../../utils/dashboard';
import { formatShortDate, latestFirst } from '../../utils/roundSchedule';
import { podium } from '../../utils/tvStage';
import { pluralSuffix } from '@/lib/practiceGames';

const SHOWN_IN_CHART = 12;
const MIN_FOR_WINS = 3; // before that everybody has won once

// The dashboard of an organizer without a league, from their own tournaments.
export function TournamentsOverview({ tournaments, myTournamentsSection }) {
  const { t, language } = useLanguage();
  const [details, setDetails] = useState(null); // { id, tournament } | { id, hasFailed: true }
  const running = tonight(tournaments);
  const finished = latestFirst(tournaments.filter(tour => tour.status === 'completed'));
  const last = finished[0];
  const lastId = last?.id;

  useEffect(() => {
    if (!lastId) return undefined;
    let isStale = false;
    tournamentService.getTournament(lastId)
      .then(tournament => { if (!isStale) setDetails({ id: lastId, tournament }); })
      .catch(error => {
        console.error('Error loading the last tournament:', error);
        if (!isStale) setDetails({ id: lastId, hasFailed: true });
      });
    return () => { isStale = true; };
  }, [lastId]);

  const current = details?.id === lastId ? details : null;
  const full = current?.tournament;
  const records = useMemo(() => full && tournamentRecords(full), [full]);
  const places = useMemo(() => {
    if (!full) return [];
    const top = podium(full, mergeBracketRounds(full.playoffs?.rounds, full.playoffMatches, full.players));
    if (!top) return [];
    const photoById = new Map((full.players || []).map(p => [p.id, p.avatar_url]));
    return [[1, top.first], [2, top.second], ...top.third.map(p => [3, p])]
      .filter(([, player]) => player)
      .map(([place, player]) => ({ place, id: player.id, name: player.name, avatarUrl: photoById.get(player.id) }));
  }, [full]);

  const chart = attendance(
    finished.slice(0, SHOWN_IN_CHART).reverse().map(tour => ({ id: tour.id, name: tour.name, date: tour.startsAt || tour.createdAt })),
    new Map(finished.map(tour => [tour.id, tour.playerCount ?? 0]))
  );
  const count = last?.playerCount ?? 0;
  const podiumCard = last && (current ? (
    <PodiumCard
      title={last.name}
      to={`/tournament/${last.id}`}
      subtitle={[last.venue, formatShortDate(last.startsAt || last.createdAt, language), t(`common.playersCount${pluralSuffix(count)}`, { count })].filter(Boolean).join(' · ')}
      places={places}
    >
      <NextStep title={t('dashboard.nextTournament')} hint={t('dashboard.sameSettings')} action={t('tournaments.duplicate')} icon={CopyPlus} to={cloneTournamentPath(last.id)} />
    </PodiumCard>
  ) : <Skeleton className="h-72 rounded-xl" />);

  return (
    <>
      <DashboardRow
        left={running.length > 0
          ? <div className="grid gap-4">{running.map(tour => <LiveRoundCard key={tour.id} tournament={tour} />)}</div>
          : podiumCard}
        right={finished.length >= MIN_FOR_WINS && <MostWinsCard rows={mostWins(finished)} />}
      />
      {last && !current?.hasFailed && (
        <RecordsStrip records={records} labels180s={t('dashboard.tournament180s')} matchesHint={last.name} />
      )}
      <DashboardRow
        left={myTournamentsSection}
        right={chart && (
          <AttendanceCard
            data={chart}
            title={t('dashboard.playersPerTournament')}
            subtitle={t(`common.tournamentsCount${pluralSuffix(chart.bars.length)}`, { count: chart.bars.length })}
          />
        )}
      />
    </>
  );
}
