import React from 'react';
import { useLanguage } from '../../contexts/LanguageContext';
import { Badge } from '@/components/ui/badge';
import { CheckoutRoute, LegPips, VisitTotal } from '../shared/DartsAccents';
import { cn } from '@/lib/utils';

// One player's column on the live scoreboard: name, legs, the big remaining
// score, checkout suggestion, the darts of the last visit and the stats line.
// `not-short:md:` is a tablet or bigger: a phone on its side is md-wide but short.
function PlayerColumn({ player, isActive, isBusting, legsToWin }) {
  const { t } = useLanguage();
  return (
    <div
      className={cn(
        'flex min-w-0 flex-col gap-1 rounded-xl border bg-card p-3 transition-colors short:p-2 not-short:md:portrait:p-4',
        // Filled, not just outlined: the thrower has to be obvious from the oche.
        isActive && 'border-primary bg-primary text-primary-foreground shadow-md',
        isBusting && 'border-destructive bg-destructive text-white'
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-sm font-medium not-short:md:text-2xl">{player.name}</span>
        <LegPips
          won={player.legs}
          total={legsToWin}
          label={`${player.legs} ${t('match.legs')}`}
          className={cn('not-short:md:gap-1.5 not-short:md:[&>span]:size-3.5', !isActive && !isBusting && 'text-primary')}
        />
      </div>
      <div className="font-display text-7xl font-semibold leading-[0.85] short:text-6xl not-short:md:text-9xl not-short:md:leading-[0.85] not-short:md:landscape:my-auto not-short:md:landscape:text-[17dvh]">{player.score}</div>
      {player.checkout && (
        <CheckoutRoute
          route={player.checkout}
          chipClassName={cn('not-short:md:h-9 not-short:md:px-2.5 not-short:md:text-2xl', (isActive || isBusting) && 'bg-black/15 text-inherit dark:bg-black/25 dark:text-inherit')}
        />
      )}
      {player.throws.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {player.throws.map((label, idx) => (
            <Badge key={idx} variant="outline" className={cn('min-w-8 px-1.5 text-[11px] tabular-nums not-short:md:min-w-11 not-short:md:text-base', (isActive || isBusting) && 'border-current/40 text-inherit')}>{label}</Badge>
          ))}
          <VisitTotal
            total={player.visitTotal}
            isBust={player.visitBust}
            // On the red busting card a red chip would vanish: dark translucent fill instead.
            className={cn('min-w-8 px-1.5 text-[11px] not-short:md:min-w-11 not-short:md:text-base', isBusting && 'bg-black/25 text-inherit dark:bg-black/25')}
          />
        </div>
      )}
      <span className={cn('text-xs tabular-nums not-short:md:text-lg', isActive || isBusting ? '' : 'text-muted-foreground')}>
        {t('match.average')} {player.average} · {t('match.darts')} {player.legDarts}
      </span>
    </div>
  );
}

// Two equal columns, phone-first; stacked on a landscape tablet, where the cards
// share the height beside the keypad instead of leaving it empty. `players` is [{ name, legs, score, checkout,
// throws, visitTotal, visitBust, average, legDarts }, ...]; the active column is filled with the
// primary colour, the busting one flashes red (timing owned by the caller).
export function Scoreboard({ players, currentPlayer, bustingPlayer, legsToWin }) {
  return (
    <div className="grid grid-cols-2 gap-2 not-short:landscape:flex-1 not-short:landscape:auto-rows-fr not-short:landscape:grid-cols-1">
      {players.map((player, idx) => (
        <PlayerColumn key={idx} player={player} legsToWin={legsToWin} isActive={currentPlayer === idx} isBusting={bustingPlayer === idx} />
      ))}
    </div>
  );
}
