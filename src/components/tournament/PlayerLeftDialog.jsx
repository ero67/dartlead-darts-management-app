import React, { useState } from 'react';
import { UserX } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { openMatchesOf } from '../../utils/walkover';

// Manager's "a player went home": every match that player has not played becomes
// a walkover, and before the playoffs start the player no longer qualifies.
// `canExclude` is that second part, `isBeingPlayed(match)` finds a match on a board.
export function PlayerLeftDialog({ open, onClose, tournament, players, canExclude, isBeingPlayed, onConfirm, onReturn, t }) {
  const [playerId, setPlayerId] = useState('');
  const [saving, setSaving] = useState(false);

  const leftIds = canExclude ? tournament.playoffSettings?.withdrawnPlayers || [] : [];
  const leftPlayers = players.filter((p) => leftIds.includes(p.id));
  const choices = players
    .filter((p) => openMatchesOf(tournament, p.id).length > 0 || (canExclude && !leftIds.includes(p.id)))
    .sort((a, b) => a.name.localeCompare(b.name));
  const player = choices.find((p) => p.id === playerId);
  const matches = player ? openMatchesOf(tournament, player.id) : [];
  const isPlaying = matches.some(isBeingPlayed);
  const opponentOf = (m) => (m.player1.id === player.id ? m.player2 : m.player1);

  const handleClose = () => {
    setPlayerId('');
    onClose();
  };
  const run = async (action) => {
    setSaving(true);
    try {
      if (await action()) handleClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(isOpen) => { if (!isOpen && !saving) handleClose(); }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('walkover.playerLeft')}</DialogTitle>
          <DialogDescription>{t('walkover.playerLeftHint')}</DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-2">
          <Label htmlFor="player-left">{t('management.player')}</Label>
          <Select value={player ? playerId : ''} onValueChange={setPlayerId} disabled={saving}>
            <SelectTrigger id="player-left" className="w-full">
              <SelectValue placeholder={t('walkover.choosePlayer')} />
            </SelectTrigger>
            <SelectContent>
              {choices.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>

        {player && (
          <div className="flex flex-col gap-2 text-sm">
            {matches.length > 0 ? (
              <>
                <p>{t('walkover.affected', { count: matches.length })}</p>
                <ul className="max-h-48 list-disc overflow-y-auto pl-5 text-muted-foreground">
                  {matches.map((m) => <li key={m.id}>{opponentOf(m).name}</li>)}
                </ul>
              </>
            ) : <p>{t('walkover.noneAffected')}</p>}
            {canExclude && tournament.playoffSettings?.enabled && <p>{t('walkover.notInPlayoffs')}</p>}
          </div>
        )}
        {isPlaying && (
          <Alert variant="destructive">
            <AlertDescription>{t('walkover.stillPlaying', { name: player.name })}</AlertDescription>
          </Alert>
        )}

        {leftPlayers.length > 0 && (
          <div className="flex flex-col gap-2 border-t pt-4">
            <h4 className="text-sm font-medium">{t('walkover.alreadyLeft')}</h4>
            {leftPlayers.map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-3 text-sm">
                <span className="truncate">{p.name}</span>
                <Button type="button" size="sm" variant="outline" disabled={saving} onClick={() => run(() => onReturn(p))}>
                  {t('walkover.backIn')}
                </Button>
              </div>
            ))}
            <p className="text-xs text-muted-foreground">{t('walkover.backInHint')}</p>
          </div>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={handleClose} disabled={saving}>{t('common.cancel')}</Button>
          <Button type="button" variant="destructive" onClick={() => run(() => onConfirm(player, matches))} disabled={!player || isPlaying || saving}>
            <UserX />
            {t('walkover.confirmLeft')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
