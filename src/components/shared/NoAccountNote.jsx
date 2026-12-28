import React from 'react';
import { UserX } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';

// What a player added by name only misses, shown where a manager types the name.
export function NoAccountNote() {
  const { t } = useLanguage();
  return (
    <p className="flex items-start gap-1.5 text-sm text-amber-700 dark:text-amber-300">
      <UserX className="mt-0.5 size-4 shrink-0" />
      {t('common.noAccountNote')}
    </p>
  );
}
