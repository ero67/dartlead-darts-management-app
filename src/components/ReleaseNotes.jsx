import React, { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useCloseOnBack } from '../hooks/useCloseOnBack';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { releaseNotes } from '../data/releaseNotes';
import { markNewsSeen, readSeenDate, unseenNotes } from '../utils/releaseNews';

const POPUP_NOTES = 2;

function Section({ title, items }) {
  const { language } = useLanguage();
  if (!items?.length) return null;
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold text-primary">{title}</h3>
      <ul className="flex flex-col gap-3">
        {items.map((item) => (
          <li key={item.en.title}>
            <p className="font-medium">{item[language].title}</p>
            <p className="text-sm text-muted-foreground">{item[language].text}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Note({ note }) {
  const { t, language } = useLanguage();
  const date = new Date(note.date).toLocaleDateString(language === 'sk' ? 'sk-SK' : 'en-GB', {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  });
  return (
    <article className="flex flex-col gap-4 border-t pt-4">
      <h2 className="text-sm text-muted-foreground">{date}</h2>
      <Section title={t('news.everyone')} items={note.everyone} />
      <Section title={t('news.managers')} items={note.managers} />
    </article>
  );
}

function NewsPopup({ notes, onClose, onOpenAll }) {
  const { t } = useLanguage();
  useCloseOnBack(true, onClose);
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('news.title')}</DialogTitle>
          <DialogDescription>{t('news.description')}</DialogDescription>
        </DialogHeader>
        {notes.map((note) => <Note key={note.date} note={note} />)}
        <DialogFooter>
          <Button variant="outline" onClick={onOpenAll}>{t('news.allNews')}</Button>
          <Button onClick={onClose}>{t('news.gotIt')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// Dashboard only: never over scoring, practice or a page someone was sent to.
export function ReleaseNotesDialog() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [seenDate, setSeenDate] = useState(readSeenDate);

  if (!user || pathname !== '/dashboard') return null;
  const notes = unseenNotes(releaseNotes, seenDate, user.created_at).slice(0, POPUP_NOTES);
  if (notes.length === 0) return null;

  const handleClose = () => {
    markNewsSeen(releaseNotes);
    setSeenDate(releaseNotes[0].date);
  };

  const handleOpenAll = () => {
    // replace: takes the place of the history entry useCloseOnBack pushed, so one Back returns here.
    navigate('/news', { replace: true });
    handleClose();
  };

  return <NewsPopup notes={notes} onClose={handleClose} onOpenAll={handleOpenAll} />;
}

export function ReleaseNotesPage() {
  const { t } = useLanguage();
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 p-4 text-foreground md:p-8">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">{t('news.title')}</h1>
        <p className="text-sm text-muted-foreground">{t('news.description')}</p>
      </div>
      {releaseNotes.map((note) => <Note key={note.date} note={note} />)}
    </div>
  );
}
