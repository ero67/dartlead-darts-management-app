import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, LogIn, Trophy } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { EmptyState } from '../shared/EmptyState';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';

// League pages while the league loads, or when it can't be opened. `path` is
// where signing in brings the visitor back to.
export function LeagueLoadState({ path, hasError, onBack }) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const navigate = useNavigate();
  if (hasError) {
    return (
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 p-4 text-foreground md:p-8">
        {/* Signed out, a members-only league looks the same as a missing one. */}
        <EmptyState
          icon={Trophy}
          title={user ? t('leagues.notFound') : t('leagues.membersOnlyTitle')}
          description={user ? undefined : t('leagues.membersOnlyText')}
        >
          {!user && (
            <Button onClick={() => navigate('/login', { state: { from: path } })}>
              <LogIn />
              {t('auth.signIn')}
            </Button>
          )}
          <Button variant={user ? 'default' : 'outline'} onClick={onBack}>
            <ArrowLeft />
            {t('leagues.backToLeagues')}
          </Button>
        </EmptyState>
      </div>
    );
  }
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 p-4 text-foreground md:p-8" aria-busy="true">
      <Skeleton className="h-8 w-40" />
      <Skeleton className="h-10 w-80 max-w-full" />
      <p className="text-sm text-muted-foreground">{t('leagues.loading')}</p>
      <Skeleton className="h-9 w-full max-w-xl" />
      <Skeleton className="h-64 w-full rounded-xl" />
    </div>
  );
}
