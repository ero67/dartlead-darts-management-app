import React, { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { StatTile } from './shared/StatTile';
import { LoadingState } from './shared/LoadingState';
import { usageService } from '../services/usageService';
import { niceMax, shares } from '../utils/usage';
import { cn } from '@/lib/utils';

const PERIODS = [7, 30, 90];
const FEATURES = [
  ['matches', 'Matches completed'],
  ['tournaments', 'Tournaments created'],
  ['practice', 'Practice games'],
  ['assistant', 'Assistant questions'],
  ['tv_open', 'TV screen opened'],
  ['export', 'Exports and shares'],
  ['qr_open', 'QR code opened'],
  ['play_click', 'Google Play button']
];
const PRACTICE_GAMES = [
  ['x01', 'X01'],
  ['oneTwentyOne', '121'],
  ['checkout', 'Checkout trainer'],
  ['aroundTheClock', 'Around the Clock'],
  ['cricket', 'Cricket']
];

// Local midnight: 'YYYY-MM-DD' alone parses as UTC and can show the day before.
const toDate = (day) => new Date(`${day}T00:00`);
const monthName = (date) => date.toLocaleDateString('en-US', { month: 'long' });
// Not en-GB, which writes "Sept".
const formatDay = (day) => `${toDate(day).getDate()} ${toDate(day).toLocaleDateString('en-US', { month: 'short' })}`;

function DevicesChart({ days }) {
  const [selected, setSelected] = useState(null);
  const max = niceMax(Math.max(0, ...days.map((d) => d.android + d.web)));
  const index = days.findIndex((d) => d.day === selected);
  const current = days[index];

  // One handler for the whole chart: columns can be under 2px, and a touch stays captured by the first one.
  const handlePointer = (event) => {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    const column = Math.floor(((event.clientX - left) / width) * days.length);
    setSelected(days[Math.min(days.length - 1, Math.max(0, column))].day);
  };

  const handleKeyDown = (event) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = index < 0 ? days.length - 1 : Math.min(days.length - 1, Math.max(0, index + step));
    setSelected(days[next].day);
  };

  return (
    <div className="flex flex-col gap-2">
      <p className="h-5 text-sm tabular-nums" aria-live="polite">
        {current && `${formatDay(current.day)} · app ${current.android} · web ${current.web}`}
      </p>
      <div className="flex gap-2 text-xs text-muted-foreground">
        <div className="relative h-40 w-8 shrink-0" aria-hidden="true">
          {[max, max / 2, 0].map((value, i) => (
            <span key={value} className="absolute right-0 -translate-y-1/2" style={{ top: `${i * 50}%` }}>{value}</span>
          ))}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div
            className="relative h-40 touch-pan-y touch-pinch-zoom"
            role="application"
            aria-label="Devices per day chart, left and right arrow keys choose a day"
            tabIndex={0}
            onKeyDown={handleKeyDown}
            onPointerDown={handlePointer}
            onPointerMove={handlePointer}
            onPointerLeave={(event) => event.pointerType === 'mouse' && setSelected(null)}
          >
            {['top-0', 'top-1/2', 'top-full'].map((top) => <div key={top} className={cn('absolute inset-x-0 border-t', top)} />)}
            <div className="relative flex h-full gap-px sm:gap-0.5">
              {days.map((d) => (
                <div
                  key={d.day}
                  className={cn('flex h-full min-w-0 flex-1 flex-col justify-end gap-0.5', d.day === selected && 'bg-foreground/10')}
                >
                  {d.web > 0 && <div className="min-h-px rounded-t-xs bg-muted-foreground/50" style={{ height: `${(d.web / max) * 100}%` }} />}
                  {d.android > 0 && <div className="min-h-px bg-primary first:rounded-t-xs" style={{ height: `${(d.android / max) * 100}%` }} />}
                </div>
              ))}
            </div>
          </div>
          <div className="flex justify-between gap-2" aria-hidden="true">
            {[0, Math.floor((days.length - 1) / 2), days.length - 1].map((i) => <span key={i}>{formatDay(days[i].day)}</span>)}
          </div>
        </div>
      </div>
    </div>
  );
}

function CountsCard({ title, rows, counts, note }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="flex flex-col divide-y text-sm">
          {rows.map(([key, label]) => (
            <li key={key} className="flex justify-between gap-3 py-2 first:pt-0 last:pb-0">
              <span>{label}</span>
              <span className="text-right font-medium tabular-nums">{counts[key] ?? 0}</span>
            </li>
          ))}
        </ul>
        {note && <p className="mt-3 text-xs text-muted-foreground">{note}</p>}
      </CardContent>
    </Card>
  );
}

function AnalyticsNumbers({ stats }) {
  // The last day is the database's today, so the month names match what it counted.
  const today = toDate(stats.days[stats.days.length - 1].day);
  const lastMonth = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  const { this_month: month, last_month: previous } = stats;
  const versions = shares(stats.versions);

  return (
    <>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatTile label="Active accounts" value={stats.active_accounts} />
        <StatTile label="New accounts" value={stats.new_accounts} />
        <StatTile label="New app devices" value={stats.new_app_devices} />
        <StatTile
          label={`Devices in ${monthName(today)}`}
          value={month.android + month.web}
          hint={`app ${month.android} · web ${month.web} · ${monthName(lastMonth)}: ${previous.android + previous.web}`}
        />
      </div>

      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>Devices per day</CardTitle>
          <div className="flex gap-4 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5"><span className="size-2.5 bg-primary" />Android app</span>
            <span className="flex items-center gap-1.5"><span className="size-2.5 bg-muted-foreground/50" />Web</span>
          </div>
        </CardHeader>
        <CardContent>
          <DevicesChart days={stats.days} />
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
        <CountsCard title="Features" rows={FEATURES} counts={stats.features} />
        <CountsCard title="Practice games" rows={PRACTICE_GAMES} counts={stats.practice_games} note="Finished games of signed-in players." />

        <Card>
          <CardHeader>
            <CardTitle>Android app versions</CardTitle>
          </CardHeader>
          <CardContent>
            {versions.length === 0 ? (
              <p className="text-sm text-muted-foreground">No app opens counted yet</p>
            ) : (
              <ul className="flex flex-col gap-3 text-sm">
                {versions.map(({ version, percent }) => (
                  <li key={version} className="flex flex-col gap-1.5">
                    <div className="flex justify-between gap-3">
                      <span>{version}</span>
                      <span className="tabular-nums">{percent}%</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                      <div className="h-full bg-primary" style={{ width: `${percent}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-xs text-muted-foreground">Apps older than the first counting version are not shown.</p>
          </CardContent>
        </Card>
      </div>
    </>
  );
}

// Admin panel tab: anonymous usage totals next to numbers the database already holds.
export function AdminAnalytics() {
  const [days, setDays] = useState(30);
  // undefined while the first answer is on its way, null when the last request failed
  const [stats, setStats] = useState(undefined);

  useEffect(() => {
    let isCurrent = true;
    usageService.getStats(days)
      .then((data) => { if (isCurrent) setStats(data); })
      .catch((error) => {
        console.error('Error loading the analytics:', error);
        if (isCurrent) setStats(null);
      });
    return () => { isCurrent = false; };
  }, [days]);

  const handlePeriodChange = (value) => {
    if (!value) return; // pressing the active period
    setDays(Number(value));
    setStats((previous) => previous || undefined); // after a failure, the spinner again
  };

  const since = stats?.counting_since;
  // The numbers on screen are still those of the previous period.
  const isStale = Boolean(stats) && stats.days.length !== days;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-semibold tracking-tight">Analytics</h2>
          {stats && (
            <p className="text-sm text-muted-foreground">
              {since ? `Counting since ${formatDay(since)} ${toDate(since).getFullYear()}` : 'Not counting yet'}
            </p>
          )}
        </div>
        <ToggleGroup type="single" variant="outline" value={String(days)} onValueChange={handlePeriodChange} aria-label="Period">
          {PERIODS.map((period) => (
            <ToggleGroupItem key={period} value={String(period)}>{period} days</ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>

      {stats === undefined && <LoadingState />}
      {stats === null && <p className="text-sm text-destructive">Could not load the analytics. Is the usage_counts migration applied?</p>}
      {stats && (
        <div className={cn('flex flex-col gap-6', isStale && 'opacity-50')} aria-busy={isStale}>
          <AnalyticsNumbers stats={stats} />
        </div>
      )}
    </div>
  );
}
