import React from 'react';
import { Crown, Medal } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { FINAL_KINDS } from '../../utils/leagueFinals';

const KIND_STYLES = {
  main: { badge: 'border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400', band: 'border-amber-500/40 bg-amber-500/10', icon: 'text-amber-500' },
  b: { badge: 'border-slate-400/50 bg-slate-400/10 text-slate-600 dark:text-slate-300', band: 'border-slate-400/50 bg-slate-400/10' },
  women: { badge: 'border-violet-500/40 bg-violet-500/10 text-violet-700 dark:text-violet-300', band: 'border-violet-500/40 bg-violet-500/10', icon: 'text-violet-500' }
};

export function FinalKindIcon({ kind, className }) {
  const Icon = kind === 'b' ? Medal : Crown;
  return <Icon className={cn(KIND_STYLES[kind].icon, className)} />;
}

// Marks a league's closing tournament: kind 'main' (Finals Night), 'b' (B Final) or 'women' (Women's Final).
export function FinalsNightBadge({ kind = 'main', className }) {
  const { t } = useLanguage();
  return (
    <Badge variant="outline" className={cn(KIND_STYLES[kind].badge, className)}>
      <FinalKindIcon kind={kind} className="text-current" />
      {t(FINAL_KINDS[kind].label)}
    </Badge>
  );
}

// Band above a closing tournament's title (registration and management pages).
export function FinalsNightBand({ kind, className }) {
  const { t } = useLanguage();
  if (!kind) return null;
  return (
    <div className={cn(
      'flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border px-3 py-2 text-sm',
      KIND_STYLES[kind].band,
      className
    )}>
      <FinalsNightBadge kind={kind} />
      <span className="text-muted-foreground">{t(FINAL_KINDS[kind].tagline)}</span>
    </div>
  );
}
