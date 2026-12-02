import { useId } from 'react';

const W = 260; // Stage 19: wide and low, so KPI cards stay compact
const H = 36;
const PAD = 3;

/**
 * A small trend line (Stage 18E) that draws itself, with a soft gradient area under it and a pulsing dot on the
 * latest value, in the workspace colours. Decorative (aria-hidden): the card it sits in states the number.
 * Needs at least two values; `null` values (no data that day) are skipped.
 * @param {{ values: (number | null)[], className?: string }} props
 */
export function Sparkline({ values, className = '' }) {
  const id = useId();
  const points = values.map((v, i) => (v === null || v === undefined ? null : { i, v })).filter(Boolean);
  if (points.length < 2) return null;
  const max = Math.max(...points.map((p) => p.v));
  const min = Math.min(...points.map((p) => p.v));
  const span = max - min || 1;
  const x = (i) => PAD + (i / Math.max(1, values.length - 1)) * (W - PAD * 2);
  const y = (v) => H - PAD - ((v - min) / span) * (H - PAD * 2);
  const xy = points.map((p) => [x(p.i), y(p.v)]);
  const line = xy.map(([px, py], k) => `${k === 0 ? 'M' : 'L'}${px.toFixed(1)},${py.toFixed(1)}`).join(' ');
  const area = `${line} L${xy.at(-1)[0].toFixed(1)},${H} L${xy[0][0].toFixed(1)},${H} Z`;
  const length = xy.reduce(
    (sum, [px, py], k) => (k === 0 ? 0 : sum + Math.hypot(px - xy[k - 1][0], py - xy[k - 1][1])),
    0,
  );
  const [lastX, lastY] = xy.at(-1);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={`h-auto w-full overflow-visible ${className}`} aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-area`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" style={{ stopColor: 'var(--color-grad-to)', stopOpacity: 0.28 }} />
          <stop offset="100%" style={{ stopColor: 'var(--color-grad-to)', stopOpacity: 0 }} />
        </linearGradient>
        <linearGradient id={`${id}-line`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" style={{ stopColor: 'var(--color-grad-from)' }} />
          <stop offset="100%" style={{ stopColor: 'var(--color-grad-to)' }} />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${id}-area)`} className="spark-fade" />
      <path
        d={line}
        fill="none"
        stroke={`url(#${id}-line)`}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="spark-draw"
        style={{ '--spark-length': length.toFixed(1) }}
      />
      <circle cx={lastX} cy={lastY} r="2.6" className="spark-fade" style={{ fill: 'var(--color-grad-to)' }} />
      <circle
        cx={lastX}
        cy={lastY}
        r="5"
        className="spark-fade"
        style={{ fill: 'var(--color-grad-to)', opacity: 0.2 }}
      />
    </svg>
  );
}
