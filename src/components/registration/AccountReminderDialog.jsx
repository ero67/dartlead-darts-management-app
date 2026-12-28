import React from 'react';
import { Play } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { QrCode } from '../shared/QrCode';
import { getPublicAppUrl } from '../../utils/publicUrl';

// Asked before the start, the last moment players can still sign up and have
// their results linked to an account.
export function AccountReminderDialog({ open, tournament, players, total, onBack, onStartAnyway }) {
  const { t } = useLanguage();

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onBack()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('common.noAccountCount', { count: players.length, total })}</DialogTitle>
          <DialogDescription>{t('registration.accountReminderText')}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-1.5">
          {players.map((player) => (
            <Badge key={player.id} variant="secondary" className="font-normal">{player.name}</Badge>
          ))}
        </div>
        <QrCode
          value={`${getPublicAppUrl()}/tournament/${tournament.id}`}
          label={t('qr.scanToRegister')}
          className="mx-auto w-full max-w-60 rounded-lg"
        />
        <DialogFooter>
          <Button variant="outline" onClick={onBack}>{t('common.back')}</Button>
          <Button onClick={onStartAnyway}>
            <Play />
            {t('registration.startAnyway')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
