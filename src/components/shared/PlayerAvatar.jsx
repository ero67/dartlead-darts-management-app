import React from 'react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { cn } from '@/lib/utils';

const TINTS = [
  'bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300',
  'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300',
  'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
  'bg-fuchsia-100 text-fuchsia-800 dark:bg-fuchsia-950 dark:text-fuchsia-300',
  'bg-cyan-100 text-cyan-800 dark:bg-cyan-950 dark:text-cyan-300',
];
const initials = (name) => (name || '?').split(/\s+/).map((w) => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();
// The same name always gets the same colour.
const tintOf = (name) => TINTS[[...(name || '')].reduce((sum, char) => sum + char.codePointAt(0), 0) % TINTS.length];

// Photo or coloured initials. Decorative: the player's name always sits next to it.
export function PlayerAvatar({ name, src, className }) {
  return (
    <Avatar className={className} aria-hidden="true">
      <AvatarImage src={src || undefined} alt="" />
      <AvatarFallback className={cn('text-[length:inherit] font-semibold', tintOf(name))}>{initials(name)}</AvatarFallback>
    </Avatar>
  );
}
