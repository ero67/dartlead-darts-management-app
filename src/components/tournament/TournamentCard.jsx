import React from 'react';
import { Link } from 'react-router-dom';
import { Trophy, Users } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { Card } from '@/components/ui/card';
import { PhaseBar } from '../shared/DartsAccents';
import { LeagueLogo } from '../shared/LeagueLogo';
import { StatusBadge } from '../shared/StatusBadge';
import { TournamentActionsMenu } from './TournamentActionsMenu';
import { formatRoundDate } from '../../utils/roundSchedule';
import { getTournamentPhase, isTournamentRunning, tournamentPhaseLabel, tournamentStatusClass } from '../../utils/tournamentStatus';
import { pluralSuffix } from '@/lib/practiceGames';
import { cn } from '@/lib/utils';

// Calendar tile coloured by status. Without a planned date it shows when the
// tournament was created: until it is finished that is muted and has no weekday,
// so it does not read as the day to turn up.
// In past years the year replaces the weekday, or last December would read as this one.
function DateTile({ tournament }) {
  const { t, language } = useLanguage();
  const planned = Boolean(tournament.startsAt);
  const iso = tournament.startsAt || tournament.createdAt;
  const solid = planned || tournament.status === 'completed';
  const date = new Date(iso);
  const pastYear = date.getFullYear() < new Date().getFullYear();
  const locale = language === 'sk' ? 'sk-SK' : 'en-GB';
  const part = (options) => new Intl.DateTimeFormat(locale, options).format(date);
  const full = planned
    ? formatRoundDate(iso, language)
    : t('tournaments.createdOn', { date: date.toLocaleDateString(locale) });
  return (
    <time
      dateTime={iso}
      title={full}
      className={cn(
        'relative flex w-12 shrink-0 flex-col items-center justify-center self-start rounded-lg border py-1 text-xs leading-4',
        solid ? tournamentStatusClass(tournament.status) : 'border-dashed text-muted-foreground'
      )}
    >
      <span className="sr-only">{full}</span>
      {solid && !pastYear && <span aria-hidden="true">{part({ weekday: 'short' })}</span>}
      <span aria-hidden="true" className="text-lg font-semibold leading-6 tabular-nums">{date.getDate()}</span>
      <span aria-hidden="true">{part({ month: 'short' })}</span>
      {pastYear && <span aria-hidden="true" className="tabular-nums">{date.getFullYear()}</span>}
    </time>
  );
}

// One tournament in the list. The name's link covers the whole card; the
// league link and the menu sit above it (z-10). The focus ring is on the card, so the
// site-wide outline is off for the name (the two-line clamp would cut it to a stray line).
export function TournamentCard({ tournament, league, showStatus, headingLevel, onDelete }) {
  const Heading = headingLevel;
  const { t, language } = useLanguage();
  const phase = getTournamentPhase(tournament);
  const running = isTournamentRunning(tournament.status);
  const totalMatches = tournament.totalMatches ?? 0;
  // List summaries know match counts; a round hydrated by opening it falls back to its phase name.
  const progressLabel = totalMatches > 0
    ? t(`common.matchCount${pluralSuffix(totalMatches)}`, { count: `${tournament.completedMatches ?? 0}/${totalMatches}` })
    : tournamentPhaseLabel(phase, t);
  const playerCount = tournament.playerCount ?? tournament.players?.length ?? 0;
  const players = t(`common.playersCount${pluralSuffix(playerCount)}`, { count: playerCount });
  // The status takes the venue's room next to a league name.
  const venue = showStatus && league ? null : tournament.venue;
  const time = tournament.startsAt && new Intl.DateTimeFormat(language === 'sk' ? 'sk-SK' : 'en-GB', { hour: '2-digit', minute: '2-digit' })
    .format(new Date(tournament.startsAt));

  return (
    <Card className="relative flex-row gap-3 p-3 transition-colors hover:bg-accent/50">
      <DateTile tournament={tournament} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        {/* Two lines: round names often end in what tells them apart ("… – 3. kolo – Cricket"). */}
        <Heading className={cn('line-clamp-2 break-words text-[0.9375rem] font-semibold leading-5', onDelete && 'pr-8')}>
          <Link
            to={`/tournament/${tournament.id}`}
            className="outline-none! after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-[3px] focus-visible:after:ring-ring"
          >
            {tournament.name}
          </Link>
        </Heading>
        {onDelete && (
          <div className="absolute right-1.5 top-1.5 z-10">
            <TournamentActionsMenu tournament={tournament} onDelete={onDelete} triggerVariant="ghost" t={t} />
          </div>
        )}
        {(showStatus || league || venue) && (
          <div className="flex min-w-0 items-center gap-1.5 text-[0.8125rem] leading-5 text-muted-foreground">
            {showStatus && <StatusBadge status={tournament.status} t={t} />}
            <LeagueLogo src={league?.logoUrl} className="size-4.5" />
            {league && (
              <Link to={`/league/${league.id}`} className="relative z-10 -my-0.5 truncate py-0.5 hover:text-foreground hover:underline">
                {league.name}
              </Link>
            )}
            {league && venue && <span aria-hidden="true">·</span>}
            {venue && <span className="min-w-0 flex-1 truncate">{venue}</span>}
          </div>
        )}
        <div className="mt-auto flex min-w-0 items-center gap-3 pt-0.5 text-[0.8125rem] leading-5">
          <div className="flex min-w-0 flex-1 items-center gap-1.5 font-medium">
            {running && (
              <>
                <PhaseBar {...phase} label={progressLabel} className="max-w-28 flex-1" />
                <span className="shrink-0 tabular-nums">{progressLabel}</span>
              </>
            )}
            {tournament.status === 'completed' && tournament.winnerName && (
              <>
                <Trophy className="size-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                <span className="sr-only">{t('tournaments.winner')}</span>
                <span className="truncate">{tournament.winnerName}</span>
              </>
            )}
            {!running && tournament.status !== 'completed' && time && (
              <span className="tabular-nums">{t('tournaments.atTime', { time })}</span>
            )}
          </div>
          <span className="flex shrink-0 items-center gap-1 text-muted-foreground" title={players}>
            <Users className="size-3.5" aria-hidden="true" />
            <span aria-hidden="true" className="tabular-nums">{playerCount}</span>
            <span className="sr-only">{players}</span>
          </span>
        </div>
      </div>
    </Card>
  );
}
