import React, { useMemo } from 'react';
import { cn } from '@/lib/utils';

const BULB_COLORS = ['#ef4444', '#facc15', '#22c55e', '#3b82f6'];
const SIZES = {
  // Flakes halved on 2026-12-18 (24 / 40 felt too busy).
  app: { bulbs: 24, flakes: 12, bulb: 'h-2.5 w-1.5', wire: 'h-4' },
  tv: { bulbs: 32, flakes: 20, bulb: 'h-4 w-2.5', wire: 'h-7' },
};

// Fairy lights along the top edge and light snowfall over the page. Purely decorative:
// never takes a tap, hidden from screen readers, and still for reduced motion (tailwind.css).
// `snow` false: everything but the falling flakes (the admin's separate snow switch).
export function ChristmasDecor({ size = 'app', snow = true }) {
  const s = SIZES[size];
  const flakes = useMemo(() => Array.from({ length: snow ? s.flakes : 0 }, () => {
    const duration = 9 + Math.random() * 9;
    return {
      left: `${Math.random() * 100}%`,
      size: 3 + Math.random() * 4,
      duration: `${duration}s`,
      // Negative delay: the snow is already spread over the screen on load.
      delay: `${-Math.random() * duration}s`,
      drift: `${(Math.random() - 0.5) * 80}px`,
    };
  }), [s.flakes, snow]);

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-40 overflow-hidden">
      {flakes.map((f, i) => (
        <span
          key={i}
          // The TV display is always dark, whatever the device's own theme.
          className={cn('xmas-flake absolute -top-4 rounded-full', size === 'tv' ? 'bg-white/80' : 'bg-sky-300/70 dark:bg-white/80')}
          style={{ left: f.left, width: f.size, height: f.size, animationDuration: f.duration, animationDelay: f.delay, '--xmas-drift': f.drift }}
        />
      ))}
      <div className={cn('absolute inset-x-0 flex justify-between px-2', s.wire)} style={{ top: 'var(--safe-area-inset-top, 0px)' }}>
        <span className="absolute inset-x-0 top-1 h-px bg-zinc-500/50" />
        {Array.from({ length: s.bulbs }, (_, i) => (
          <span key={i} className={cn('relative flex flex-col items-center', i % 2 ? 'translate-y-1' : 'translate-y-0.5')}>
            <span className="h-1 w-1 rounded-[1px] bg-zinc-500" />
            <span
              className={cn('xmas-bulb rounded-full', s.bulb)}
              style={{ backgroundColor: BULB_COLORS[i % 4], color: BULB_COLORS[i % 4], animationDelay: `${(i % 5) * 0.45}s` }}
            />
          </span>
        ))}
      </div>
      {size === 'tv' && (
        <>
          <div className="xmas-drift absolute inset-x-0 bottom-0 h-5" />
          <div className="xmas-sleigh absolute left-0 top-[9%] w-[26rem]">
            <DartSleigh />
          </div>
        </>
      )}
    </div>
  );
}

// One dart, pointing right: flight, shaft, barrel, point.
function Dart({ x, y, color }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <polygon points="0,-7 12,0 0,7" fill={color} />
      <rect x="10" y="-1.5" width="12" height="3" fill="#94a3b8" />
      <rect x="22" y="-3" width="16" height="6" rx="2" fill="#e2e8f0" />
      <polygon points="38,-1.2 52,0 38,1.2" fill="#cbd5e1" />
    </g>
  );
}

const DARTS = [{ x: 120, y: 30, color: '#22c55e' }, { x: 160, y: 22, color: '#facc15' }, { x: 200, y: 28, color: '#ef4444' }];

// Santa's sleigh, pulled by three flying darts instead of reindeer.
function DartSleigh() {
  return (
    <svg viewBox="0 -8 260 72" className="w-full overflow-visible">
      <circle cx="28" cy="22" r="9" fill="#92400e" />
      <ellipse cx="48" cy="26" rx="11" ry="10" fill="#dc2626" />
      <circle cx="50" cy="12" r="6" fill="#fcd9b6" />
      <circle cx="50" cy="18" r="5" fill="#f8fafc" />
      <polygon points="43,9 57,9 46,-2" fill="#dc2626" />
      <circle cx="46" cy="-2" r="2" fill="#f8fafc" />
      <path d="M20 30H78Q92 30 94 18L100 18Q98 46 72 46H28Q18 46 20 30Z" fill="#dc2626" />
      <path d="M14 56H80Q96 56 98 44M30 46V56M70 46V56" fill="none" stroke="#facc15" strokeWidth="3" />
      {DARTS.map((d) => <line key={d.x} x1="96" y1="30" x2={d.x} y2={d.y} stroke="#facc15" strokeWidth="1" />)}
      {DARTS.map((d) => <Dart key={d.x} {...d} />)}
    </svg>
  );
}

// A small lit tree (TV header, next to the clock). Size it with a height class.
export function ChristmasTree({ className }) {
  return (
    <svg viewBox="0 0 24 30" aria-hidden="true" className={cn('w-auto shrink-0', className)}>
      <polygon points="12,3 19,12 5,12" fill="#16a34a" />
      <polygon points="12,7 21,19 3,19" fill="#15803d" />
      <polygon points="12,12 23,26 1,26" fill="#166534" />
      <rect x="10" y="26" width="4" height="4" fill="#92400e" />
      <polygon points="12,0 13.2,2.6 16,2.8 13.8,4.5 14.5,7.2 12,5.7 9.5,7.2 10.2,4.5 8,2.8 10.8,2.6" fill="#facc15" />
      {[[10, 10, 0], [14, 15, 1], [8, 17, 2], [15, 22, 3], [9, 23, 0], [12, 20, 2]].map(([cx, cy, c], i) => (
        <circle key={i} cx={cx} cy={cy} r="1.3" className="xmas-bulb" fill={BULB_COLORS[c]} style={{ animationDelay: `${i * 0.37}s` }} />
      ))}
    </svg>
  );
}

// A Santa hat for the logo: the parent needs `relative`, the className places and sizes it.
export function SantaHat({ className }) {
  return (
    <svg viewBox="0 0 32 28" aria-hidden="true" className={cn('pointer-events-none absolute', className)}>
      <path d="M5 21 C7 11 13 4 21 4 C26 4 29 8 28 14 C25 10 21 10 19 12 C23 15 26 18 27 21 Z" fill="#dc2626" />
      <rect x="2.5" y="19.5" width="27" height="7" rx="3.5" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="0.75" />
      <circle cx="28" cy="15" r="3.25" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="0.75" />
    </svg>
  );
}
