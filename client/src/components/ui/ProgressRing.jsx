import { useId } from 'react';

/**
 * A ring that fills to a percentage (Stage 18E), in the workspace gradient, with the number in the middle. It fills
 * once when it appears (CSS; shown full at once with reduced motion or paused animations).
 * The number is real text, so screen readers read it; `label` names what it measures.
 * @param {{ value: number | null, label: string, size?: number, stroke?: number, track?: string,
 *           className?: string }} props  `track` is the colour class of the empty ring.
 */
export function ProgressRing({ value, label, size = 112, stroke = 9, track = 'stroke-line', className = '' }) {
  const id = useId();
  const r = (size - stroke) / 2;
  const length = 2 * Math.PI * r;
  const pct = value === null || value === undefined ? 0 : Math.max(0, Math.min(100, value));
  const offset = length * (1 - pct / 100);
  return (
    <div className={`relative shrink-0 ${className}`} style={{ width: size, height: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden="true">
        <defs>
          <linearGradient id={`${id}-ring`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" style={{ stopColor: 'var(--color-grad-from)' }} />
            <stop offset="100%" style={{ stopColor: 'var(--color-grad-to)' }} />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className={track} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          stroke={`url(#${id}-ring)`}
          className="ring-fill"
          style={{ '--ring-length': length.toFixed(1), '--ring-offset': offset.toFixed(1) }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="font-mono text-headline font-bold tabular-nums">
          {value === null || value === undefined ? '—' : `${Math.round(value)}%`}
        </span>
        <span className="max-w-[80%] text-overline leading-tight font-medium opacity-80">{label}</span>
      </div>
    </div>
  );
}
