import React from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock, Crown, Trophy, Users } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { Card } from '@/components/ui/card';
import { LeagueLogo } from '../shared/LeagueLogo';
import { formatRoundDate } from '../../utils/roundSchedule';
import { pluralSuffix } from '@/lib/practiceGames';

function Count({ icon, value, label }) {
  const Icon = icon;
  return (
    <span className="flex shrink-0 items-center gap-1 text-muted-foreground" title={label}>
      <Icon className="size-3.5" aria-hidden="true" />
      <span aria-hidden="true" className="tabular-nums">{value}</span>
      <span className="sr-only">{label}</span>
    </span>
  );
}

// One league in the list, built like TournamentCard: the name's link covers the whole card.
export function LeagueCard({ league, headingLevel }) {
  const Heading = headingLevel;
  const { t, language } = useLanguage();
  const countOf = (key, n) => t(`common.${key}${pluralSuffix(n)}`, { count: n });
  const members = league.memberCount || 0;
  const tournaments = league.tournamentCount || 0;

  // Short date ("so 30. jan o 14:30"): Intl's own short Slovak form is "so 30. 1.".
  const next = league.nextRoundAt && new Date(league.nextRoundAt);
  const part = (options) => new Intl.DateTimeFormat(language === 'sk' ? 'sk-SK' : 'en-GB', options).format(next);
  const nextRound = next && (
    <time
      dateTime={league.nextRoundAt}
      title={formatRoundDate(league.nextRoundAt, language)}
      className="flex min-w-0 items-center gap-1.5 font-medium"
    >
      <CalendarClock className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="sr-only">{t('leagues.nextRound')}</span>
      <span className="truncate">
        {part({ weekday: 'short' })} {next.getDate()}{language === 'sk' && '.'} {part({ month: 'short' })}{' '}
        {t('tournaments.atTime', { time: part({ hour: '2-digit', minute: '2-digit' }) })}
      </span>
    </time>
  );
  const leader = league.leaderName && (
    <p className="flex min-w-0 items-center gap-1.5">
      <Crown className="size-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
      <span className="sr-only">{t('leagues.leader')}</span>
      <span className="truncate font-medium">{league.leaderName}</span>
      {league.leaderPoints != null && (
        <span className="shrink-0 tabular-nums text-muted-foreground" title={countOf('pointsCount', league.leaderPoints)}>
          <span aria-hidden="true">{league.leaderPoints} {t('common.pts')}</span>
          <span className="sr-only">{countOf('pointsCount', league.leaderPoints)}</span>
        </span>
      )}
    </p>
  );

  return (
    <Card className="relative flex-row gap-3 p-3 transition-colors hover:bg-accent/50">
      {league.logoUrl
        ? <LeagueLogo src={league.logoUrl} className="size-12 rounded-lg" />
        : (
          <span className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-secondary text-muted-foreground" aria-hidden="true">
            <Crown className="size-5" />
          </span>
        )}
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-[0.8125rem] leading-5">
        <Heading className="line-clamp-2 break-words text-[0.9375rem] font-semibold leading-5">
          {/* The focus ring is on the card; see TournamentCard. */}
          <Link
            to={`/league/${league.id}`}
            className="outline-none! after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-[3px] focus-visible:after:ring-ring"
          >
            {league.name}
          </Link>
        </Heading>
        {league.description && <p className="truncate text-muted-foreground">{league.description}</p>}
        {/* Without a next round the leader takes its place in the bottom row. */}
        {nextRound && leader}
        <div className="mt-auto flex min-w-0 items-center gap-3 pt-0.5">
          <div className="min-w-0 flex-1">{nextRound || leader}</div>
          <Count icon={Trophy} value={tournaments} label={countOf('tournamentsCount', tournaments)} />
          <Count icon={Users} value={members} label={countOf('membersCount', members)} />
        </div>
      </div>
    </Card>
  );
}
