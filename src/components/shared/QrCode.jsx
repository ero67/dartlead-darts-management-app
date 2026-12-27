import React, { useMemo } from 'react';
import { modulesOf } from '@/lib/qrCode';

// Always dark on white, in the dark theme too: many phone cameras do not read
// an inverted code.
export function QrCode({ value, label, className }) {
  const { size, path } = useMemo(() => {
    const qr = modulesOf(value);
    return { size: qr.size, path: qr.data.flatMap((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : ''))).join('') };
  }, [value]);
  return (
    <svg viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" role="img" aria-label={label} className={className}>
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}
