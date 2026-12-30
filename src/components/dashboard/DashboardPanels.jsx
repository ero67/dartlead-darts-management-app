import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Trophy } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { PlayerLink } from '../league/PlayerLink';
import { PlayerAvatar } from '../shared/PlayerAvatar';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { formatShortDate } from '../../utils/roundSchedule';
import { pluralSuffix } from '@/lib/practiceGames';
import { cn } from '@/lib/utils';

// Wide left column, narrow right one; one column until there is room for both.
export function DashboardRow({ left, right }) {
  if (!left && !right) return null;
  return <div className={cn('grid gap-4', left && right && 'xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]')}>{left}{right}</div>;
}

function PanelHeader({ title, subtitle, children }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="flex min-w-0 flex-col">
        <h2 className="text-base font-semibold leading-5">{title}</h2>
        <p className="truncate text-[0.8125rem] leading-5 text-muted-foreground">{subtitle}</p>
      </div>
      {children}
    </div>
  );
}

// Top five of the season. `rows`: [{ id, name, played, points }], in order.
export function TableCard({ rows, avatarById, subtitle, to }) {
  const { t } = useLanguage();
  const roundsOf = (n) => t(`common.roundsCount${pluralSuffix(n)}`, { count: n });
  return (
    <Card className="gap-2.5 p-4">
      <PanelHeader title={t('dashboard.table')} subtitle={subtitle}>
        <Button asChild variant="ghost" size="sm" className="-mr-2 -mt-1 text-muted-foreground">
          <Link to={to}>{t('dashboard.fullTable')}<ArrowRight /></Link>
        </Button>
      </PanelHeader>
      <ol className="flex flex-col">
        {rows.slice(0, 5).map((row, i) => (
          <li key={row.id} className="flex items-center gap-2.5 py-1.75 text-sm">
            <span className="w-4 shrink-0 text-[0.8125rem] tabular-nums text-muted-foreground">{i + 1}</span>
            <PlayerAvatar name={row.name} src={avatarById.get(row.id)} className="size-7 text-[0.6875rem]" />
            <PlayerLink player={row} className="min-w-0 truncate" />
            <span className="ml-auto shrink-0 text-[0.8125rem] tabular-nums text-muted-foreground">{roundsOf(row.played || 0)}</span>
            <span className="w-10 shrink-0 text-right font-display text-2xl font-bold leading-6 tabular-nums">
              {row.points}<span className="sr-only"> {t('leagues.points')}</span>
            </span>
          </li>
        ))}
      </ol>
    </Card>
  );
}

// Without a league: who has won most of the organizer's tournaments.
export function MostWinsCard({ rows }) {
  const { t } = useLanguage();
  return (
    <Card className="gap-2.5 p-4">
      <PanelHeader title={t('dashboard.mostWins')} subtitle={t('dashboard.mostWinsHint')} />
      <ol className="flex flex-col">
        {rows.map(row => (
          <li key={row.name} className="flex items-center gap-2.5 py-1.75 text-sm">
            <PlayerAvatar name={row.name} className="size-7 text-[0.6875rem]" />
            <span className="min-w-0 flex-1 truncate font-medium">{row.name}</span>
            <Trophy className="size-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            <span className="font-display text-2xl font-bold leading-6 tabular-nums">{row.wins}</span>
          </li>
        ))}
      </ol>
    </Card>
  );
}

// Best numbers of a season or a tournament. `records`: null while loading.
export function RecordsStrip({ records, avatarById, labels180s, matchesHint }) {
  const { t } = useLanguage();
  const items = [
    { key: 'checkout', label: t('dashboard.highestCheckout'), ...records?.checkout },
    { key: 'average', label: t('dashboard.bestMatchAverage'), ...records?.average, value: records?.average?.value.toFixed(1) },
    { key: '180s', label: labels180s, ...records?.oneEighties, detail: records?.oneEighties && t('dashboard.ownShare', { count: records.oneEighties.own }) },
    { key: 'matches', label: t('dashboard.matchesPlayed'), value: records?.matches, detail: matchesHint },
  ];
  // Cricket has only matches: one number is not worth a strip.
  if (records && !records.checkout && !records.average && !records.oneEighties) return null;
  return (
    <Card className="gap-0 overflow-hidden py-0">
      {/* The grid is pulled over the card's edge so only inner lines show, in two columns or four. */}
      <dl className="-ml-px -mt-px grid grid-cols-2 lg:grid-cols-4">
        {items.map(({ key, label, value, player, detail }) => (
          <div key={key} className="flex min-w-0 flex-col gap-1 border-l border-t px-4 py-3.5">
            <dt className="truncate text-[0.8125rem] leading-5 text-muted-foreground">{label}</dt>
            {records ? (
              <dd className="flex flex-col gap-1">
                <span className="font-display text-4xl font-bold leading-9 tabular-nums">{value ?? '–'}</span>
                <span className="flex h-5 min-w-0 items-center gap-1.5 text-[0.8125rem]">
                  {player && <PlayerAvatar name={player.name} src={avatarById?.get(player.id)} className="size-5 text-[0.5625rem]" />}
                  {player && <PlayerLink player={player} className="min-w-0 truncate" />}
                  {/* Takes only the room the name leaves. */}
                  <span className={cn('min-w-0 flex-1 truncate text-muted-foreground', player && 'max-sm:hidden')}>{detail}</span>
                </span>
              </dd>
            ) : (
              <dd><Skeleton className="h-15 w-24" /></dd>
            )}
          </div>
        ))}
      </dl>
    </Card>
  );
}

const MAX_AXIS_LABELS = 12;

// Players per round (utils/dashboard attendance). Pointer, touch or arrow keys pick
// a column; its number and name show, and screen readers hear them.
export function AttendanceCard({ data, title, subtitle }) {
  const { t, language } = useLanguage();
  const [pickedIndex, setPickedIndex] = useState(null);
  const { bars, average } = data;
  const last = bars.length - 1;
  const active = Math.min(pickedIndex ?? last, last);
  const highest = Math.max(...bars.map(bar => bar.count));
  const highestIndex = bars.findIndex(bar => bar.count === highest);
  const every = Math.ceil(bars.length / MAX_AXIS_LABELS);
  const playersOf = (n) => t(`common.playersCount${pluralSuffix(n)}`, { count: n });
  const columns = { gridTemplateColumns: `repeat(${bars.length}, minmax(0, 1fr))` };

  const handlePointer = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    setPickedIndex(Math.min(last, Math.max(0, Math.floor(((e.clientX - box.left) / box.width) * bars.length))));
  };
  const handleKeyDown = (e) => {
    const move = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, Home: -bars.length, End: bars.length }[e.key];
    if (!move) return;
    e.preventDefault();
    setPickedIndex(Math.min(last, Math.max(0, active + move)));
  };

  return (
    <Card className="gap-3 p-4">
      <PanelHeader
        title={title}
        subtitle={pickedIndex === null ? subtitle : `${bars[active].name} · ${formatShortDate(bars[active].date, language)}`}
      >
        <span className="flex shrink-0 items-baseline gap-1.5">
          <span className="font-display text-3xl font-bold leading-8 tabular-nums">{average}</span>
          <span className="text-[0.8125rem] text-muted-foreground">{t('dashboard.average')}</span>
        </span>
      </PanelHeader>
      <div className="mt-auto flex flex-col gap-1">
        <div
          role="slider"
          tabIndex={0}
          aria-label={title}
          aria-valuemin={1}
          aria-valuemax={bars.length}
          aria-valuenow={active + 1}
          aria-valuetext={`${bars[active].name}: ${playersOf(bars[active].count)}`}
          onPointerDown={handlePointer}
          onPointerMove={handlePointer}
          onPointerLeave={(e) => { if (e.pointerType === 'mouse') setPickedIndex(null); }}
          onBlur={() => setPickedIndex(null)}
          onKeyDown={handleKeyDown}
          className="grid h-36 touch-pan-y items-end justify-items-center gap-1 rounded-sm border-b outline-none focus-visible:ring-2 focus-visible:ring-ring sm:gap-1.5"
          style={columns}
        >
          {bars.map((bar, i) => (
            <span key={bar.id} className="flex h-full w-full max-w-6 flex-col items-center justify-end gap-0.5" aria-hidden="true">
              {(i === active || i === highestIndex) && (
                <span className={cn('text-xs leading-4 tabular-nums', i === active ? 'font-medium' : 'text-muted-foreground')}>{bar.count}</span>
              )}
              {/* 85%: room for the number above the highest column. */}
              <span
                className={cn('w-full shrink-0 rounded-t', i === active ? 'bg-primary' : 'bg-muted-foreground/60')}
                style={{ height: `${(bar.count / highest) * 85}%` }}
              />
            </span>
          ))}
        </div>
        {bars[0].number ? (
          <div className="grid justify-items-center gap-1 text-xs leading-4 tabular-nums text-muted-foreground sm:gap-1.5" style={columns} aria-hidden="true">
            {bars.map((bar, i) => <span key={bar.id}>{(last - i) % every === 0 ? bar.number : ''}</span>)}
          </div>
        ) : (
          <div className="flex justify-between text-xs leading-4 text-muted-foreground" aria-hidden="true">
            <span>{formatShortDate(bars[0].date, language)}</span>
            <span>{formatShortDate(bars[last].date, language)}</span>
          </div>
        )}
      </div>
    </Card>
  );
}
