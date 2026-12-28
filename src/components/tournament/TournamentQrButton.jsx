import React, { useState } from 'react';
import { Download, QrCode as QrIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { QrCode } from '../shared/QrCode';
import { useLanguage } from '../../contexts/LanguageContext';
import { deliverFile, exportFileName } from '../../lib/exportShare';
import { qrPosterBlob } from '../../lib/qrCode';
import { getPublicAppUrl } from '../../utils/publicUrl';
import { usageService } from '../../services/usageService';

// Shows the tournament's QR code: hold up the phone, or save it to print.
export function TournamentQrButton({ tournament, ...buttonProps }) {
  const { t } = useLanguage();
  const [isOpen, setIsOpen] = useState(false);
  const link = `${getPublicAppUrl()}/tournament/${tournament.id}`;
  const caption = t(tournament.status === 'open_for_registration' ? 'qr.scanToRegister' : 'qr.scanToFollow');

  const handleOpen = () => {
    setIsOpen(true);
    usageService.track('qr_open');
  };

  const handleSave = async () => {
    try {
      const blob = await qrPosterBlob(link, { title: tournament.name, caption });
      await deliverFile({ blob, filename: exportFileName(tournament.name, 'qr', 'png'), title: tournament.name });
    } catch (error) {
      console.error('Error saving QR code:', error);
      toast.error(t('export.failed'));
    }
  };

  return (
    <>
      <Button variant="outline" onClick={handleOpen} {...buttonProps}>
        <QrIcon />
        {t('qr.button')}
      </Button>
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{tournament.name}</DialogTitle>
            <DialogDescription>{caption}</DialogDescription>
          </DialogHeader>
          <QrCode value={link} label={caption} className="mx-auto w-full max-w-80 rounded-lg" />
          <p className="break-all text-center text-xs text-muted-foreground">{link}</p>
          <DialogFooter>
            <Button onClick={handleSave}>
              <Download />
              {t('qr.save')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
