import React, { useEffect, useRef } from 'react';
import { Crown } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { LiveDot } from '../shared/DartsAccents';
import { LeagueLogo } from '../shared/LeagueLogo';
import { leagueActivity } from '../../utils/dashboard';
import { formatShortDate } from '../../utils/roundSchedule';
import { cn } from '@/lib/utils';

// One button per league, for managers of several. The dot shows a league night
// going on in a league that is not the open one.
export function LeagueSwitcher({ leagues, tournaments, selectedId, onSelect }) {
  const { t, language } = useLanguage();
  const selectedRef = useRef(null);
  // On a phone the row scrolls sideways and the open league can start outside it.
  useEffect(() => { selectedRef.current?.scrollIntoView({ inline: 'nearest', block: 'nearest' }); }, []);
  const describe = (activity) => {
    if (activity.kind === 'live') return activity.count > 0 ? t('dashboard.boardsLive', { count: activity.count }) : t('tournaments.statusStarted');
    if (activity.kind === 'next') return t('dashboard.nextRoundOn', { date: formatShortDate(activity.at, language) });
    if (activity.kind === 'last') return t('dashboard.lastPlayedOn', { date: formatShortDate(activity.at, language) });
    return t('dashboard.noRoundYet');
  };
  return (
    <div role="group" aria-label={t('dashboard.myLeagues')} className="-mx-4 flex scroll-px-4 gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0">
      {leagues.map(league => {
        const activity = leagueActivity(league, tournaments);
        const isSelected = league.id === selectedId;
        return (
          <button
            key={league.id}
            ref={isSelected ? selectedRef : undefined}
            type="button"
            aria-pressed={isSelected}
            onClick={() => onSelect(league.id)}
            className={cn(
              'flex max-w-64 shrink-0 items-center gap-2.5 rounded-xl border bg-card py-2 pl-2 pr-3.5 text-left transition-colors',
              isSelected ? 'border-primary bg-primary/10' : 'hover:bg-accent/50'
            )}
          >
            {league.logoUrl
              ? <LeagueLogo src={league.logoUrl} className="size-9 rounded-lg" />
              : (
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-secondary text-muted-foreground" aria-hidden="true">
                  <Crown className="size-4" />
                </span>
              )}
            <span className="flex min-w-0 flex-col">
              <span className="truncate text-sm font-semibold leading-5">{league.name}</span>
              <span className={cn('flex items-center gap-1.5 truncate text-[0.8125rem] leading-5', activity.kind === 'live' ? 'text-live-solid dark:text-live' : 'text-muted-foreground')}>
                {activity.kind === 'live' && <LiveDot />}
                {describe(activity)}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
