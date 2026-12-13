import React from 'react';
import { Crown, Medal } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

// Marks a league's closing tournament: kind 'main' (Finals Night) or 'b' (B Final).
export function FinalsNightBadge({ kind = 'main', className }) {
  const { t } = useLanguage();
  const isMain = kind === 'main';
  return (
    <Badge
      variant="outline"
      className={cn(
        isMain
          ? 'border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400'
          : 'border-slate-400/50 bg-slate-400/10 text-slate-600 dark:text-slate-300',
        className
      )}
    >
      {isMain ? <Crown /> : <Medal />}
      {t(isMain ? 'leagues.finalsNight' : 'leagues.bFinal')}
    </Badge>
  );
}

// Band above a closing tournament's title (registration and management pages).
export function FinalsNightBand({ kind, className }) {
  const { t } = useLanguage();
  if (!kind) return null;
  const isMain = kind === 'main';
  return (
    <div className={cn(
      'flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border px-3 py-2 text-sm',
      isMain ? 'border-amber-500/40 bg-amber-500/10' : 'border-slate-400/50 bg-slate-400/10',
      className
    )}>
      <FinalsNightBadge kind={kind} />
      <span className="text-muted-foreground">{t(isMain ? 'leagues.finalsNightTagline' : 'leagues.bFinalTagline')}</span>
    </div>
  );
}
