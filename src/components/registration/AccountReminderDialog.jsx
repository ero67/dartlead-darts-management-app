import React, { useState } from 'react';
import { Play } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { QrCode } from '../shared/QrCode';
import { getPublicAppUrl } from '../../utils/publicUrl';

// Asked before the start, the last moment players can still sign up and have
// their results linked to an account.
export function AccountReminderDialog({ open, tournament, players, total, onBack, onStartAnyway }) {
  const { t } = useLanguage();
  const [isHiddenNextTime, setIsHiddenNextTime] = useState(false);

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onBack()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('registration.continueTitle')}</DialogTitle>
          <DialogDescription>
            <span className="font-medium text-foreground">{t('common.noAccountCount', { count: players.length, total })}.</span>{' '}
            {t('registration.continueText')}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-1.5">
          {players.map((player) => (
            <Badge key={player.id} variant="secondary" className="font-normal">{player.name}</Badge>
          ))}
        </div>
        <p className="border-t pt-4 text-sm text-muted-foreground">{t('registration.accountReminderText')}</p>
        <QrCode
          value={`${getPublicAppUrl()}/tournament/${tournament.id}`}
          label={t('qr.scanToRegister')}
          className="mx-auto w-full max-w-60 rounded-lg"
        />
        {/* Pinned: with many names on a phone the way forward must not scroll out of sight. */}
        <div className="sticky -bottom-6 -mx-6 -mb-6 flex flex-col gap-4 bg-background px-6 pt-3 pb-6">
          <Label htmlFor="account-reminder-hide" className="font-normal">
            <Checkbox
              id="account-reminder-hide"
              checked={isHiddenNextTime}
              onCheckedChange={(checked) => setIsHiddenNextTime(checked === true)}
            />
            {t('registration.dontShowAgain')}
          </Label>
          <DialogFooter>
            <Button variant="outline" onClick={onBack}>{t('common.back')}</Button>
            <Button onClick={() => onStartAnyway(isHiddenNextTime)}>
              <Play />
              {t('registration.continueAnyway')}
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}
