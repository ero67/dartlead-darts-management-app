import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Trophy } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { useTournament } from '../../contexts/TournamentContext';
import { PlayerLink } from '../league/PlayerLink';
import { LiveDot, PhaseBar } from '../shared/DartsAccents';
import { LeagueLogo } from '../shared/LeagueLogo';
import { PlayerAvatar } from '../shared/PlayerAvatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useLiveBoards } from '../../hooks/useLiveBoards';
import { formatTime } from '../../utils/roundSchedule';
import { getTournamentPhase } from '../../utils/tournamentStatus';
import { boardNumberOf } from '../../utils/tvStage';
import { pluralSuffix } from '@/lib/practiceGames';
import { cn } from '@/lib/utils';

function LeadHeader({ logoUrl, title, to, subtitle, children }) {
  return (
    <div className="flex items-center gap-2.5 px-4 pt-4">
      {logoUrl
        ? <LeagueLogo src={logoUrl} className="size-7 rounded-md" />
        : <Trophy className="size-5.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />}
      <div className="flex min-w-0 flex-1 flex-col">
        <h2 className="truncate text-base font-semibold leading-5">
          <Link to={to} className="hover:underline">{title}</Link>
        </h2>
        {subtitle && <p className="truncate text-[0.8125rem] leading-5 text-muted-foreground">{subtitle}</p>}
      </div>
      {children}
    </div>
  );
}

// One board: both players, legs and what is left (Cricket: points). The one throwing is bright.
function BoardRow({ match, showsBoard }) {
  const { t } = useLanguage();
  const board = boardNumberOf(match);
  const sides = [
    { player: match.player1, legs: match.player1_legs, score: match.player1_current_score },
    { player: match.player2, legs: match.player2_legs, score: match.player2_current_score },
  ];
  return (
    <li className="flex items-center gap-3 border-t px-4 py-1.5">
      {showsBoard && <span className="w-13 shrink-0 text-[0.8125rem] text-muted-foreground">{board && `${t('tv.board')} ${board}`}</span>}
      <div className="flex min-w-0 flex-1 flex-col">
        {sides.map(({ player, legs, score }, i) => (
          <div key={i} className="flex items-center gap-2 text-sm leading-6.5">
            <PlayerAvatar name={player?.name} src={player?.avatar_url} className="size-5.5 text-[0.625rem]" />
            <span className="min-w-0 flex-1 truncate font-medium">{player?.name || t('management.tbd')}</span>
            <span className="tabular-nums text-muted-foreground"><span className="sr-only">{t('management.legs')} </span>{legs || 0}</span>
            <span className={cn('w-12 text-right font-display text-2xl font-bold leading-6 tabular-nums', match.current_player !== i && 'text-muted-foreground')}>
              {score ?? match.starting_score}
            </span>
          </div>
        ))}
      </div>
    </li>
  );
}

// Tonight: a running tournament with its boards.
export function LiveRoundCard({ tournament, logoUrl }) {
  const { t, language } = useLanguage();
  const { reloadTournaments } = useTournament();
  const boards = useLiveBoards([tournament.id], reloadTournaments);
  const phase = getTournamentPhase(tournament);
  const total = tournament.totalMatches ?? 0;
  const progress = t(`common.matchCount${pluralSuffix(total)}`, { count: `${tournament.completedMatches ?? 0}/${total}` });
  const players = tournament.playerCount ?? 0;
  const liveCount = boards ? boards.length : tournament.inProgressMatches ?? 0;
  const path = `/tournament/${tournament.id}`;
  return (
    <Card className="gap-0 py-0">
      <LeadHeader
        logoUrl={logoUrl}
        title={tournament.name}
        to={path}
        subtitle={[
          tournament.venue,
          tournament.startsAt && t('dashboard.startedFrom', { time: formatTime(tournament.startsAt, language) }),
          t(`common.playersCount${pluralSuffix(players)}`, { count: players }),
        ].filter(Boolean).join(' · ')}
      >
        {liveCount > 0 && (
          <Badge className="border-transparent bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-200">
            <LiveDot />
            {t('dashboard.boardsLive', { count: liveCount })}
          </Badge>
        )}
      </LeadHeader>
      <ul className="mt-3.5 flex flex-1 flex-col">
        {boards?.map(match => <BoardRow key={match.id} match={match} showsBoard={boards.some(boardNumberOf)} />)}
        {boards?.length === 0 && (
          <li className="flex flex-1 items-center justify-center border-t px-4 py-6 text-center text-sm text-muted-foreground">{t('dashboard.noBoardLive')}</li>
        )}
      </ul>
      <div className="flex items-center gap-3 border-t py-2 pl-4 pr-2 text-sm">
        <PhaseBar {...phase} label={progress} className="min-w-0 flex-1" />
        <span className="shrink-0 font-medium tabular-nums">{progress}</span>
        <Button asChild variant="ghost" size="sm">
          <Link to={path}>{t('dashboard.manage')}<ArrowRight /></Link>
        </Button>
      </div>
    </Card>
  );
}

// Reading order 1, 2, 3; shown 2 | 1 | 3.
const STEP = {
  1: { order: 'order-2', avatar: 'size-16 text-xl', name: 'text-base', plinth: 'h-15 bg-amber-400/25 text-3xl text-amber-700 dark:bg-amber-400/20 dark:text-amber-300' },
  2: { order: 'order-1', avatar: 'size-12 text-base', name: 'text-sm', plinth: 'h-10.5 bg-muted text-2xl text-muted-foreground' },
  3: { order: 'order-3', avatar: 'size-12 text-base', name: 'text-sm', plinth: 'h-8 bg-muted text-2xl text-muted-foreground' },
};

// A quiet day: who won last (`places`: [{ place, id, name, avatarUrl }], a shared 3rd
// comes twice) and, as children, what to do next.
export function PodiumCard({ logoUrl, title, to, subtitle, places, children }) {
  const { t } = useLanguage();
  return (
    <Card className="gap-0 overflow-hidden py-0">
      <LeadHeader logoUrl={logoUrl} title={title} to={to} subtitle={subtitle} />
      {places.length > 0 && (
        <ol className="mx-auto flex w-full max-w-2xl flex-1 items-end gap-2 px-4 pt-4 sm:px-8">
          {[1, 2, 3].map(place => {
            const people = places.filter(p => p.place === place);
            if (people.length === 0) return null;
            return (
              <li key={place} className={cn('flex min-w-0 flex-1 flex-col items-center', STEP[place].order)}>
                <span className="sr-only">{t('dashboard.place', { place })}</span>
                <span className="flex -space-x-2">
                  {people.map(p => <PlayerAvatar key={p.id} name={p.name} src={p.avatarUrl} className={STEP[place].avatar} />)}
                </span>
                <span className={cn('flex w-full flex-col items-center py-1.5 text-center leading-5', STEP[place].name)}>
                  {people.map(p => <PlayerLink key={p.id} player={p} className="line-clamp-2 max-w-full font-semibold wrap-break-word" />)}
                </span>
                <span aria-hidden="true" className={cn('flex w-full justify-center rounded-t-lg pt-1.5 font-display font-bold leading-none', STEP[place].plinth)}>{place}</span>
              </li>
            );
          })}
        </ol>
      )}
      {children}
    </Card>
  );
}

export function NextStep({ title, hint, action, icon, to, isPrimary }) {
  const Icon = icon;
  return (
    <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3">
      <div className="flex min-w-0 flex-col">
        <span className="text-sm font-semibold leading-5">{title}</span>
        <span className="text-[0.8125rem] leading-5 text-muted-foreground">{hint}</span>
      </div>
      <Button asChild variant={isPrimary ? 'default' : 'outline'}>
        <Link to={to}><Icon />{action}</Link>
      </Button>
    </div>
  );
}
