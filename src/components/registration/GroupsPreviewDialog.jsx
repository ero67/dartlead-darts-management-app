import React, { useEffect, useRef, useState } from 'react';
import { Play, Shuffle, Star, Users } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { matchCount, movePlayer, sheetColumns, swapPlayers, tooSmallGroup } from '../../utils/draftGroups';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

const COLUMNS = { 1: 'grid-cols-1', 2: 'grid-cols-2', 3: 'grid-cols-2 md:grid-cols-3', 4: 'grid-cols-2 md:grid-cols-4' };

const initials = (name) => (name || '?').split(/\s+/).map((w) => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();
const hueOf = (name) => [...(name || '')].reduce((sum, ch) => (sum * 31 + ch.charCodeAt(0)) % 360, 7);
// Saved names are always "Group A"; the sheet shows only the letter.
const letterOf = (group) => group.name.replace(/^Group /, '');

function PlayerAvatar({ player, className }) {
  return (
    <Avatar className={className} aria-hidden="true">
      <AvatarImage src={player.avatar_url || undefined} alt="" />
      <AvatarFallback
        style={{ '--hue': hueOf(player.name) }}
        className="bg-[hsl(var(--hue)_55%_90%)] text-xs font-semibold text-[hsl(var(--hue)_60%_25%)] dark:bg-[hsl(var(--hue)_30%_27%)] dark:text-[hsl(var(--hue)_70%_87%)]"
      >
        {initials(player.name)}
      </AvatarFallback>
    </Avatar>
  );
}

// The draw before the tournament officially starts: tap a player, then a group
// letter to move them or a player in another group to swap the two.
export function GroupsPreviewDialog({ open, onClose, groups, seededPlayerIds, onChangeGroups, onRegenerate, onConfirm, isStarting }) {
  const { t } = useLanguage();
  const [pickedId, setPickedId] = useState(null);
  const sheetRef = useRef(null);

  const canMove = groups.length > 1;
  const pickedGroup = groups.find((g) => g.players.some((p) => p.id === pickedId));
  const picked = pickedGroup?.players.find((p) => p.id === pickedId);
  const tooSmall = tooSmallGroup(groups);

  // On a phone the letter bar takes room from the sheet and could cover the picked player.
  useEffect(() => {
    if (pickedId) sheetRef.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [pickedId]);

  const handleClose = () => {
    setPickedId(null);
    onClose();
  };

  const handleShuffle = () => {
    setPickedId(null);
    onRegenerate();
  };

  const applyChange = (nextGroups) => {
    onChangeGroups(nextGroups);
    setPickedId(null);
    // The pressed letter disappears with the bar: keep keyboard focus on the player.
    requestAnimationFrame(() => {
      const player = sheetRef.current?.querySelector(`[data-player-id="${pickedId}"]`);
      player?.focus({ preventScroll: true });
      // Follow the player only for the keyboard; a tap would jump away from the group being edited.
      if (player?.matches(':focus-visible')) player.scrollIntoView({ block: 'nearest' });
    });
  };

  // Esc first drops the pick: closing would throw away the whole edited draw.
  const handleEscape = (event) => {
    if (!picked) return;
    event.preventDefault();
    setPickedId(null);
  };

  const handlePlayerClick = (player, group) => {
    if (!picked) setPickedId(player.id);
    else if (player.id === pickedId) setPickedId(null);
    else if (group.id === pickedGroup.id) setPickedId(player.id);
    else applyChange(swapPlayers(groups, pickedId, player.id));
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && handleClose()}>
      <DialogContent className="flex flex-col p-4 sm:max-w-4xl sm:p-6" onEscapeKeyDown={handleEscape}>
        <DialogHeader className="flex-row items-center justify-between gap-4 pr-8 text-left">
          <div className="flex min-w-0 flex-col gap-1">
            <DialogTitle>{t('registration.groupPreviewTitle')}</DialogTitle>
            <DialogDescription className="tabular-nums">
              {t('registration.groupSummary', {
                players: groups.reduce((sum, g) => sum + g.players.length, 0),
                groups: groups.filter((g) => g.players.length > 0).length,
                matches: matchCount(groups),
              })}
            </DialogDescription>
          </div>
          <Button type="button" variant="outline" className="h-11 min-w-11" onClick={handleShuffle} disabled={isStarting}>
            <Shuffle />
            <span className="max-sm:sr-only">{t('registration.regenerateGroups')}</span>
          </Button>
        </DialogHeader>

        {/* relative: keeps the sr-only labels inside this scroller, or they stretch the whole popup. */}
        <div ref={sheetRef} className="relative min-h-48 flex-1 overflow-y-auto rounded-xl border">
          {/* Every cell draws its right and bottom line; the last ones fall under the frame. */}
          <div className={cn('grid overflow-hidden', COLUMNS[sheetColumns(groups.length)])}>
            {groups.map((group) => {
              const label = t('registration.groupLabel', { group: letterOf(group) });
              return (
                <section key={group.id} aria-label={label} className="-mr-px -mb-px border-r border-b p-1.5 pb-2.5 sm:p-2 sm:pb-3">
                  <div className="flex items-center justify-between gap-2 px-2 pt-1.5 pb-1">
                    <h3 aria-label={label} className="text-2xl font-semibold">{letterOf(group)}</h3>
                    <span
                      className={cn(
                        'inline-flex items-center gap-1 rounded-full text-sm text-muted-foreground tabular-nums',
                        group.players.length === 1 && 'bg-amber-100 px-2 py-0.5 font-medium text-amber-900 dark:bg-amber-400/15 dark:text-amber-300'
                      )}
                    >
                      <Users className="size-3.5" aria-hidden="true" />
                      <span className="sr-only">{t('registration.players')}: </span>
                      {group.players.length}
                    </span>
                  </div>
                  {group.players.map((player) => {
                    const isPicked = player.id === pickedId;
                    return (
                      <button
                        key={player.id}
                        type="button"
                        data-player-id={player.id}
                        aria-pressed={canMove ? isPicked : undefined}
                        disabled={!canMove || isStarting}
                        onClick={() => handlePlayerClick(player, group)}
                        className={cn(
                          'flex min-h-12 w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset enabled:hover:bg-accent',
                          isPicked && 'bg-primary/10 ring-2 ring-primary ring-inset enabled:hover:bg-primary/10'
                        )}
                      >
                        <span className="relative shrink-0">
                          <PlayerAvatar player={player} className="size-9" />
                          {seededPlayerIds.has(player.id) && (
                            <span className="absolute -right-1 -bottom-1 rounded-full bg-background p-0.5">
                              <Star role="img" aria-label={t('registration.seeded')} className="size-3 fill-current text-amber-600 dark:text-amber-400" />
                            </span>
                          )}
                        </span>
                        <span className="min-w-0 flex-1 leading-tight [overflow-wrap:anywhere]">{player.name}</span>
                      </button>
                    );
                  })}
                  {group.players.length === 0 && (
                    <p className="px-2 py-2 text-sm text-muted-foreground">{t('registration.groupEmpty')}</p>
                  )}
                </section>
              );
            })}
          </div>
        </div>

        {canMove && (
          <div className="flex shrink-0 items-center md:min-h-16">
            {picked ? (
              <div className="flex w-full flex-col gap-2.5 rounded-xl bg-muted p-2.5 md:flex-row md:items-center">
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <PlayerAvatar player={picked} className="size-9" />
                  <p className="min-w-0 text-sm leading-tight text-muted-foreground">
                    <span className="font-semibold text-foreground">{picked.name}:</span>{' '}
                    {t('registration.groupMoveTo')}
                  </p>
                </div>
                <div className="grid grid-cols-4 gap-2 md:flex md:flex-wrap md:justify-end">
                  {groups.map((group) => (
                    <Button
                      key={group.id}
                      type="button"
                      variant="outline"
                      className="h-11 text-base font-semibold md:w-11"
                      aria-label={t('registration.groupLabel', { group: letterOf(group) })}
                      disabled={group.id === pickedGroup.id || isStarting}
                      onClick={() => applyChange(movePlayer(groups, pickedId, group.id))}
                    >
                      {letterOf(group)}
                    </Button>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">{t('registration.groupPreviewHint')}</p>
            )}
          </div>
        )}

        <DialogFooter className="shrink-0 flex-row flex-wrap items-center border-t pt-4">
          <p role="status" className={cn('w-full flex-1 text-sm max-sm:basis-full', tooSmall ? 'font-medium' : 'text-muted-foreground max-sm:sr-only')}>
            {tooSmall ? t('registration.groupTooSmall', { group: letterOf(tooSmall) }) : t('registration.groupMatchesLater')}
          </p>
          <Button variant="outline" className="h-11 max-sm:flex-1" onClick={handleClose}>{t('registration.cancel')}</Button>
          <Button className="h-11 max-sm:flex-[2]" onClick={onConfirm} disabled={isStarting || Boolean(tooSmall)}>
            <Play />
            {isStarting ? t('common.loading') : t('registration.startTournament')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
