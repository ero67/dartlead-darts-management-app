import React, { useMemo, useState } from 'react';
import { Trophy, Target, Zap, Award, Hash, Download, Loader, Crown, Flame } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { Avatar, AvatarFallback, AvatarGroup, AvatarImage } from '@/components/ui/avatar';
import { LeagueLogo } from './shared/LeagueLogo';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter, CardHeader } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { deliverFile, exportFileName } from '../lib/exportShare';
import { tournamentToPngBlob, imageLabels } from '../lib/tournamentImage';
import { isValidLegDartCount, cricketPlayerRecords } from '../utils/dartStats';
import { isCricketGame } from '../lib/cricket';
import logo from '../assets/logo-128.webp';
import { usePlayerStrengths } from '../hooks/usePlayerStrengths';
import { biggestUpset, firstResultAt, formatChance } from '../utils/upsets';

// Visual order 2 | 1 | 3; DOM order stays 1, 2, 3 for screen readers.
const PODIUM_STEP = {
  1: { order: 'order-2', plinth: 'h-24 bg-amber-400/25 text-amber-700 sm:h-32 dark:bg-amber-400/15 dark:text-amber-300' },
  2: { order: 'order-1', plinth: 'h-16 bg-muted text-muted-foreground sm:h-24' },
  3: { order: 'order-3', plinth: 'h-11 bg-muted/60 text-muted-foreground sm:h-16' }
};
const initials = (name) => (name || '?').split(/\s+/).map((w) => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();

// Find the best value AND all players who share it.
const findBestWithTies = (map, valueFn, compareFn) => {
  let bestValue = null;
  let winners = [];
  map.forEach(entry => {
    const val = valueFn(entry);
    if (val === null || val === undefined) return;
    if (bestValue === null || compareFn(val, bestValue) > 0) {
      bestValue = val;
      winners = [entry];
    } else if (compareFn(val, bestValue) === 0) {
      winners.push(entry);
    }
  });
  return { bestValue, winners };
};

// Cricket awards: best tournament MPR, best match MPR and best visit (marks).
// Values are rounded before comparing so ties show as ties.
const cricketAwards = (matches, t) => {
  const records = cricketPlayerRecords(matches);
  const round2 = (v) => Math.round(v * 100) / 100;
  const higher = (a, b) => a - b;
  const defs = [
    { key: 'bestMpr', icon: <Target size={28} />, label: t('summary.bestTournamentMpr'), value: (r) => (r.darts > 0 ? round2((r.marks / r.darts) * 3) : null), fmt: (v) => v.toFixed(2) },
    { key: 'bestMatchMpr', icon: <Zap size={28} />, label: t('summary.bestMatchMpr'), value: (r) => (r.bestMatch ? round2(r.bestMatch.mpr) : null), fmt: (v) => v.toFixed(2), opponent: (r) => r.bestMatch.opponent },
    { key: 'bestVisit', icon: <Award size={28} />, label: t('summary.bestVisit'), value: (r) => r.bestVisit || null, fmt: String }
  ];
  return defs.flatMap(({ key, icon, label, value, fmt, opponent }) => {
    const { bestValue, winners } = findBestWithTies(records, value, higher);
    if (bestValue === null) return [];
    return [{
      key, icon, label,
      players: winners.map(w => w.player),
      value: fmt(bestValue),
      subtitle: opponent && winners.length === 1 ? `vs ${opponent(winners[0])?.name || '?'}` : null
    }];
  });
};

/**
 * TournamentSummary – shown automatically when a tournament is completed.
 * Displays:
 *  1. Top-3 podium (from playoff results)
 *  2. Stat award cards (best average, best checkout, most 180s, fewest darts leg)
 *  3. "Powered by DartLead" branding at the bottom
 *
 * Award cards support ties – when multiple players share the same best value
 * they are all shown inside a single card.
 */
export function TournamentSummary({ tournament }) {
  const { t } = useLanguage();
  const [exporting, setExporting] = useState(false);

  const handleExportImage = async () => {
    setExporting(true);
    try {
      // Share sheet on Android / mobile browsers, download elsewhere.
      const blob = await tournamentToPngBlob(tournament, imageLabels(t), {
        awards: allAwards.map((a) => ({ label: a.label, value: a.value, players: a.players.map((p) => p.name || '?') }))
      });
      await deliverFile({
        blob,
        filename: exportFileName(tournament.name, 'summary', 'png'),
        title: tournament.name,
        text: `${tournament.name} · dartlead.app`
      });
    } catch (error) {
      console.error('Export failed:', error);
    } finally {
      setExporting(false);
    }
  };

  // ── helpers ──────────────────────────────────────────────────────────
  const getCheckoutValue = (checkout) => {
    if (typeof checkout === 'number') return checkout;
    if (typeof checkout === 'string') {
      const parts = checkout.split('+').map(p => p.trim());
      let total = 0;
      parts.forEach(part => {
        part = part.trim();
        if (part.startsWith('T')) total += parseInt(part.substring(1)) * 3;
        else if (part.startsWith('D')) total += parseInt(part.substring(1)) * 2;
        else if (part.startsWith('S')) total += parseInt(part.substring(1));
        else { const n = parseInt(part); if (!isNaN(n)) total += n; }
      });
      return total;
    }
    return 0;
  };

  // ── Collect all completed matches ────────────────────────────────────
  const allMatches = useMemo(() => {
    const matches = [];
    const uniqueGroups = (() => {
      if (!tournament?.groups) return [];
      const seen = new Set();
      return tournament.groups.filter(g => { if (seen.has(g.id)) return false; seen.add(g.id); return true; });
    })();
    uniqueGroups.forEach(group => {
      (group.matches || []).forEach(m => { if (m.status === 'completed' && m.result) matches.push(m); });
    });
    (tournament?.playoffMatches || []).forEach(m => { if (m.status === 'completed' && m.result) matches.push(m); });
    return matches;
  }, [tournament]);

  // ── Build a lookup from playoffMatches (DB source of truth) ────────
  // playoffs.rounds (JSONB) can be stale if the save raced; playoffMatches
  // always come fresh from the matches table.
  const playoffMatchMap = useMemo(() => {
    const map = new Map();
    (tournament?.playoffMatches || []).forEach(m => map.set(m.id, m));
    return map;
  }, [tournament?.playoffMatches]);

  // Helper: given a match from playoffs.rounds, return the freshest data
  // by overlaying the DB version if available.
  const getFreshMatch = (bracketMatch) => {
    if (!bracketMatch) return bracketMatch;
    const dbMatch = playoffMatchMap.get(bracketMatch.id);
    if (dbMatch) {
      return {
        ...bracketMatch,                       // keep structural flags (isThirdPlaceMatch etc.)
        status: dbMatch.status,                 // actual status from DB
        result: dbMatch.result || bracketMatch.result,
        player1: dbMatch.player1 || bracketMatch.player1,
        player2: dbMatch.player2 || bracketMatch.player2,
      };
    }
    return bracketMatch;
  };

  // ── Determine Top 3 ─────────────────────────────────────────────────
  const podium = useMemo(() => {
    const playoffs = tournament?.playoffs;
    if (!playoffs?.rounds?.length) return [];

    const rounds = playoffs.rounds;
    const finalRound = rounds[rounds.length - 1];
    if (!finalRound?.matches) return [];

    // Use structural info from rounds but overlay fresh DB results
    const finalMatch = getFreshMatch(finalRound.matches.find(m => !m.isThirdPlaceMatch));
    const thirdPlaceMatch = getFreshMatch(finalRound.matches.find(m => m.isThirdPlaceMatch));

    const result = [];

    // 1st and 2nd from the final
    if (finalMatch?.status === 'completed' && finalMatch.result) {
      const winnerId = finalMatch.result.winner;
      const first = winnerId === finalMatch.player1?.id ? finalMatch.player1 : finalMatch.player2;
      const second = winnerId === finalMatch.player1?.id ? finalMatch.player2 : finalMatch.player1;
      const { player1Legs: l1, player2Legs: l2 } = finalMatch.result;
      const finalScore = l1 == null || l2 == null ? null : (first === finalMatch.player1 ? `${l1}–${l2}` : `${l2}–${l1}`);
      if (first) result.push({ place: 1, player: first, finalScore });
      if (second) result.push({ place: 2, player: second });
    }

    // 3rd from 3rd-place match
    if (thirdPlaceMatch?.status === 'completed' && thirdPlaceMatch.result) {
      const winnerId = thirdPlaceMatch.result.winner;
      const third = winnerId === thirdPlaceMatch.player1?.id ? thirdPlaceMatch.player1 : thirdPlaceMatch.player2;
      if (third) result.push({ place: 3, player: third });
    } else if (!thirdPlaceMatch && rounds.length >= 2) {
      // No 3rd place match – find semifinal losers
      const semiRound = rounds[rounds.length - 2];
      if (semiRound?.matches) {
        semiRound.matches.forEach(bm => {
          const m = getFreshMatch(bm);
          if (m.status === 'completed' && m.result) {
            const loserId = m.result.winner === m.player1?.id ? m.player2?.id : m.player1?.id;
            const loser = loserId === m.player1?.id ? m.player1 : m.player2;
            if (loser) result.push({ place: 3, player: loser });
          }
        });
      }
    }

    return result;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tournament]);

  const isCricket = isCricketGame(tournament?.gameType);
  // Podium players come from the playoffs JSON ({id, name}); photos live on the player rows.
  const avatarById = useMemo(() => new Map((tournament?.players || []).map(p => [p.id, p.avatar_url])), [tournament?.players]);

  // Tournament W–L and average (X01) or MPR (Cricket) for the podium.
  const podiumStats = useMemo(() => {
    const stats = new Map();
    allMatches.forEach(m => {
      [[m.player1, m.result.player1Stats], [m.player2, m.result.player2Stats]].forEach(([p, s]) => {
        if (!p?.id) return;
        if (!stats.has(p.id)) stats.set(p.id, { won: 0, lost: 0, score: 0, darts: 0 });
        const r = stats.get(p.id);
        if (m.result.winner === p.id) r.won += 1; else if (m.result.winner) r.lost += 1;
        r.score += Number(isCricket ? s?.marks : s?.totalScore) || 0;
        r.darts += Number(isCricket ? s?.darts : s?.totalDarts) || 0;
      });
    });
    return stats;
  }, [allMatches, isCricket]);

  // ── Compute stat awards (with tie support) ───────────────────────────
  const awards = useMemo(() => {
    if (isCricket) return cricketAwards(allMatches, t);
    const playerTotalStats = new Map();
    const playerBestAvg = new Map();
    const playerCheckouts = new Map();
    const player180s = new Map();
    const playerBestLeg = new Map();

    allMatches.forEach(match => {
      const processPlayerStats = (player, stats, opponent) => {
        if (!player?.id || !stats) return;
        const pid = player.id;

        // Tournament average accumulator
        if (!playerTotalStats.has(pid)) {
          playerTotalStats.set(pid, { player, totalScore: 0, totalDarts: 0, matchCount: 0 });
        }
        const totals = playerTotalStats.get(pid);
        totals.totalScore += stats.totalScore || 0;
        totals.totalDarts += stats.totalDarts || 0;
        totals.matchCount += 1;

        // Best single-match average
        if (stats.average > 0) {
          const existing = playerBestAvg.get(pid);
          if (!existing || stats.average > existing.average) {
            playerBestAvg.set(pid, { player, average: stats.average, opponent: opponent?.name || '?' });
          }
        }

        // Checkouts
        if (stats.checkouts?.length) {
          stats.checkouts.forEach(co => {
            const val = getCheckoutValue(co.checkout);
            if (val > 0) {
              const existing = playerCheckouts.get(pid);
              if (!existing) {
                playerCheckouts.set(pid, { player, highest: val, count: 1 });
              } else {
                existing.highest = Math.max(existing.highest, val);
                existing.count += 1;
              }
            }
          });
        }

        // 180s
        const count180 = Number(stats.oneEighties || 0);
        if (count180 > 0) {
          const existing = player180s.get(pid);
          if (!existing) {
            player180s.set(pid, { player, count: count180 });
          } else {
            existing.count += count180;
          }
        }

        // Fewest darts in a leg
        if (stats.legs?.length) {
          stats.legs.forEach(leg => {
            if (!leg?.isWin || !leg.darts) return;
            // Skip impossible dart counts (e.g. corrupt "1-dart leg").
            if (!isValidLegDartCount(leg.darts, match.startingScore)) return;
            const existing = playerBestLeg.get(pid);
            if (!existing || leg.darts < existing.darts) {
              playerBestLeg.set(pid, { player, darts: leg.darts, opponent: opponent?.name || '?' });
            }
          });
        } else if (stats.checkouts?.length) {
          stats.checkouts.forEach(co => {
            let totalDarts = co.totalDarts || co.darts;
            if ((!totalDarts || totalDarts <= 3) && stats.legAverages?.length >= co.leg) {
              const legAvg = stats.legAverages[co.leg - 1];
              if (legAvg > 0) {
                const startingScore = match.startingScore || 501;
                totalDarts = Math.round((startingScore / legAvg) * 3);
              }
            }
            // Skip impossible dart counts (corrupt data or a bad estimate).
            if (!isValidLegDartCount(totalDarts, match.startingScore)) return;
            const existing = playerBestLeg.get(pid);
            if (!existing || totalDarts < existing.darts) {
              playerBestLeg.set(pid, { player, darts: totalDarts, opponent: opponent?.name || '?' });
            }
          });
        }
      };

      processPlayerStats(match.player1, match.result?.player1Stats, match.player2);
      processPlayerStats(match.player2, match.result?.player2Stats, match.player1);
    });

    // --- Build award list ---
    const awardList = [];

    // 1. Best tournament average
    const tournAvgMap = new Map();
    playerTotalStats.forEach(({ player, totalScore, totalDarts, matchCount }) => {
      if (totalDarts > 0 && matchCount >= 1) {
        const avg = (totalScore / totalDarts) * 3;
        // Round to 1 decimal for tie comparison
        const roundedAvg = Math.round(avg * 10) / 10;
        tournAvgMap.set(player.id, { player, value: roundedAvg });
      }
    });
    {
      const { bestValue, winners } = findBestWithTies(
        tournAvgMap,
        e => e.value,
        (a, b) => a - b  // higher is better
      );
      if (bestValue !== null && winners.length > 0) {
        awardList.push({
          key: 'bestAvg',
          icon: <Target size={28} />,
          label: t('summary.bestTournamentAverage') || 'Best Tournament Average',
          players: winners.map(w => w.player),
          value: bestValue.toFixed(1),
          color: '#3b82f6'
        });
      }
    }

    // 2. Best single-match average
    {
      const matchAvgMap = new Map();
      playerBestAvg.forEach(entry => {
        const rounded = Math.round(entry.average * 10) / 10;
        matchAvgMap.set(entry.player.id, { ...entry, roundedAvg: rounded });
      });
      const { bestValue, winners } = findBestWithTies(
        matchAvgMap,
        e => e.roundedAvg,
        (a, b) => a - b
      );
      if (bestValue !== null && winners.length > 0) {
        awardList.push({
          key: 'bestMatchAvg',
          icon: <Zap size={28} />,
          label: t('summary.bestMatchAverage') || 'Best Match Average',
          players: winners.map(w => w.player),
          value: bestValue.toFixed(1),
          subtitle: winners.length === 1 ? `vs ${winners[0].opponent}` : null,
          color: '#8b5cf6'
        });
      }
    }

    // 3. Highest checkout
    {
      const { bestValue, winners } = findBestWithTies(
        playerCheckouts,
        e => e.highest,
        (a, b) => a - b
      );
      if (bestValue !== null && winners.length > 0) {
        awardList.push({
          key: 'bestCheckout',
          icon: <Award size={28} />,
          label: t('summary.highestCheckout') || 'Highest Checkout',
          players: winners.map(w => w.player),
          value: bestValue,
          color: '#10b981'
        });
      }
    }

    // 4. Most 180s
    {
      const { bestValue, winners } = findBestWithTies(
        player180s,
        e => e.count,
        (a, b) => a - b
      );
      if (bestValue !== null && winners.length > 0) {
        awardList.push({
          key: 'most180s',
          icon: <Trophy size={28} />,
          label: t('summary.most180s') || 'Most 180s',
          players: winners.map(w => w.player),
          value: bestValue,
          color: '#f59e0b'
        });
      }
    }

    // 5. Fewest darts (single leg) – lower is better
    {
      const { bestValue, winners } = findBestWithTies(
        playerBestLeg,
        e => e.darts,
        (a, b) => b - a  // lower is better, so invert comparison
      );
      if (bestValue !== null && winners.length > 0) {
        awardList.push({
          key: 'fewestDarts',
          icon: <Hash size={28} />,
          label: t('summary.fewestDartsLeg') || 'Fewest Darts (Single Leg)',
          players: winners.map(w => w.player),
          value: `${bestValue} ${t('management.darts') || 'darts'}`,
          subtitle: winners.length === 1 ? `vs ${winners[0].opponent}` : null,
          color: '#ef4444'
        });
      }
    }

    return awardList;
  }, [allMatches, isCricket, t]);

  // Biggest upset: the winner with the lowest chance beforehand, rated on
  // form from before the tournament's first result.
  const upsetPlayerIds = useMemo(() => (isCricket ? [] : (tournament?.players || []).map(p => p.id)), [isCricket, tournament?.players]);
  const strengthsBefore = usePlayerStrengths(upsetPlayerIds, 0, firstResultAt(allMatches));
  const upset = biggestUpset(allMatches, strengthsBefore);
  // biggestUpset skips Cricket matches: X01 strengths say nothing about them.
  const allAwards = upset ? [...awards, {
    key: 'upset',
    icon: <Flame size={28} />,
    label: t('summary.biggestUpset'),
    players: [upset.winner],
    value: formatChance(upset.chance),
    subtitle: t('summary.upsetSubtitle', { score: upset.score, loser: upset.loser?.name || '?' })
  }] : awards;

  // ── Render ───────────────────────────────────────────────────────────
  const placeLabel = {
    1: t('summary.firstPlace') || '1st Place',
    2: t('summary.secondPlace') || '2nd Place',
    3: t('summary.thirdPlace') || '3rd Place',
  };

  const branding = (
    <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
      <img src={logo} alt="DartLead" className="size-6" />
      <span>{t('summary.poweredBy') || 'Powered by'} <strong className="font-semibold text-foreground">DartLead</strong></span>
    </div>
  );

  return (
    <div className="flex flex-col gap-4 text-foreground">
      <div className="flex flex-wrap items-center justify-end gap-4">
        <Button variant="outline" onClick={handleExportImage} disabled={exporting}>
          {exporting ? <Loader className="animate-spin" /> : <Download />}
          {exporting ? (t('summary.exporting') || 'Exporting...') : (t('summary.exportImage') || 'Export as Image')}
        </Button>
      </div>

      <div className="flex flex-col gap-6 rounded-xl bg-background">
        <Card>
          <CardHeader className="flex items-center gap-4">
            {tournament.leagueLogoUrl ? (
              <LeagueLogo src={tournament.leagueLogoUrl} className="size-12" />
            ) : tournament.leagueFinal === 'main' ? (
              <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-amber-500/10 text-amber-500">
                <Crown className="size-6" />
              </div>
            ) : (
              <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Trophy className="size-6" />
              </div>
            )}
            <div className="flex min-w-0 flex-col gap-1">
              <span className="truncate text-xs font-medium uppercase tracking-wider text-muted-foreground">{tournament.name}</span>
              <h2 className="text-2xl font-semibold tracking-tight">
                {podium.length > 0 && tournament.leagueFinal
                  ? t(tournament.leagueFinal === 'main' ? 'leagues.finalsChampionTitle' : 'leagues.bFinalChampionTitle')
                  : podium.length > 0
                  ? (t('summary.finalStandings') || 'Final Standings')
                  : tournament.status === 'completed'
                    ? (t('summary.tournamentCompleted') || 'Tournament Completed')
                    : (t('summary.title') || 'Tournament Summary')}
              </h2>
            </div>
          </CardHeader>

          {/* Podium */}
          {podium.length > 0 && (
            <CardContent>
              <ol className="xmas-gifts relative mx-auto grid max-w-2xl grid-cols-3 items-end gap-2 overflow-hidden border-b sm:gap-4">
                {[1, 2, 3].map(place => {
                  const entries = podium.filter(p => p.place === place);
                  if (entries.length === 0) return null;
                  const isWinner = place === 1;
                  const isShared = entries.length > 1;
                  return (
                    <li key={place} aria-label={placeLabel[place]} className={cn('flex min-w-0 flex-col items-center', PODIUM_STEP[place].order)}>
                      <div className={cn('flex w-full flex-col items-center pb-3', isShared ? 'gap-4' : 'gap-2')}>
                        {isWinner && <Crown aria-hidden className="size-7 text-amber-500" />}
                        {/* Shared place (two semi-final losers): one avatar pair keeps the column below the winner. */}
                        {isShared && (
                          <AvatarGroup>
                            {entries.map(({ player }) => (
                              <Avatar key={player?.id} className="size-10">
                                <AvatarImage src={avatarById.get(player?.id) || undefined} alt="" />
                                <AvatarFallback className="font-semibold">{initials(player?.name)}</AvatarFallback>
                              </Avatar>
                            ))}
                          </AvatarGroup>
                        )}
                        {entries.map(({ player, finalScore }) => {
                          const s = podiumStats.get(player?.id);
                          const avg = s?.darts > 0 ? ((s.score / s.darts) * 3).toFixed(isCricket ? 2 : 1) : null;
                          return (
                            <div key={player?.id} className="flex w-full flex-col items-center gap-1.5 text-center">
                              {!isShared && (
                                <Avatar className={cn(isWinner ? 'size-16 ring-4 ring-amber-400/50 sm:size-20' : 'size-12 sm:size-14')}>
                                  <AvatarImage src={avatarById.get(player?.id) || undefined} alt="" />
                                  <AvatarFallback className={cn('font-semibold', isWinner && 'bg-amber-400/20 text-xl text-amber-800 dark:text-amber-200')}>
                                    {initials(player?.name)}
                                  </AvatarFallback>
                                </Avatar>
                              )}
                              <span className={cn('w-full text-balance break-words font-semibold leading-tight', isWinner ? 'text-base sm:text-xl' : 'text-sm sm:text-base')}>
                                {player?.name || '?'}
                              </span>
                              {s && (
                                <span className="flex flex-wrap justify-center gap-x-1.5 text-xs tabular-nums text-muted-foreground">
                                  {avg && <span>{t(isCricket ? 'summary.podiumMpr' : 'summary.podiumAverage', { value: avg })}</span>}
                                  <span>{t('summary.podiumRecord', { won: s.won, lost: s.lost })}</span>
                                </span>
                              )}
                              {finalScore && (
                                <span className="rounded-full bg-amber-400/20 px-2.5 py-0.5 text-xs font-medium tabular-nums text-amber-800 dark:text-amber-200">
                                  {t('summary.podiumFinal', { score: finalScore })}
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                      <div
                        aria-hidden
                        className={cn(
                          'flex w-full items-start justify-center rounded-t-lg pt-1.5 font-display text-4xl font-semibold leading-none sm:pt-2 sm:text-5xl',
                          'origin-bottom motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-6 motion-safe:duration-700 motion-safe:ease-out',
                          PODIUM_STEP[place].plinth
                        )}
                      >
                        {place}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </CardContent>
          )}

          {podium.length === 0 && tournament.status === 'completed' && (
            <CardContent>
              <p className="text-sm text-muted-foreground">{t('summary.noPodiumAvailable') || 'No playoff results available for podium display.'}</p>
            </CardContent>
          )}
        </Card>

        {/* Stat Awards */}
        {allAwards.length > 0 && (
          <div className="flex flex-col gap-3">
            <h3 className="text-lg font-semibold tracking-tight">{t('summary.tournamentAwards') || 'Tournament Awards'}</h3>
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {allAwards.map(award => (
                <Card key={award.key} className="flex-row items-start gap-4 px-5 py-5">
                  <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                    {award.icon}
                  </div>
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{award.label}</span>
                    <span className="font-semibold">
                      {award.players.map((p, i) => (
                        <span key={p.id}>
                          {p.name || '?'}{i < award.players.length - 1 ? ', ' : ''}
                        </span>
                      ))}
                    </span>
                    <span className="font-display text-3xl font-semibold">{award.value}</span>
                    {award.subtitle && <span className="text-xs text-muted-foreground">{award.subtitle}</span>}
                  </div>
                </Card>
              ))}
            </div>
          </div>
        )}

        {allAwards.length === 0 && (
          <p className="text-sm text-muted-foreground">{t('summary.noAwardsAvailable') || 'No statistics available for awards.'}</p>
        )}

        {/* Bottom branding */}
        <Card className="py-4">
          <CardFooter className="justify-center">{branding}</CardFooter>
        </Card>
      </div>
    </div>
  );
}
