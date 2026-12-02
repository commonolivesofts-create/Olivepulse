import { useId, useRef, useState } from 'react';

const W = 340;
const H = 170;
const PAD = { left: 34, right: 10, top: 16, bottom: 22 };

/** Smooth path through the points (Catmull-Rom as cubic Béziers), never overshooting far between close values. */
function smoothPath(points) {
  return points
    .map((p, i) => {
      if (i === 0) return `M${p[0]},${p[1]}`;
      const p0 = points[i - 2] ?? points[i - 1];
      const p1 = points[i - 1];
      const p3 = points[i + 1] ?? p;
      const c1 = [p1[0] + (p[0] - p0[0]) / 6, p1[1] + (p[1] - p0[1]) / 6];
      const c2 = [p[0] - (p3[0] - p1[0]) / 6, p[1] - (p3[1] - p1[1]) / 6];
      return `C${c1[0]},${c1[1]} ${c2[0]},${c2[1]} ${p[0]},${p[1]}`;
    })
    .join(' ');
}

/** Rounds the axis down / up to a step of 5 around the values, so the line fills the chart. */
function axisRange(values, { floor = 0, ceil = 100 } = {}) {
  const real = values.filter((v) => v !== null && v !== undefined);
  if (real.length === 0) return [floor, ceil];
  const lo = Math.max(floor, Math.floor((Math.min(...real) - 2) / 5) * 5);
  const hi = Math.min(ceil, Math.ceil((Math.max(...real) + 1) / 5) * 5);
  return hi - lo < 10 ? [Math.max(floor, hi - 10), Math.max(hi, floor + 10)] : [lo, hi];
}

/**
 * Line and area chart (Stage 19): a smooth accent line over a soft gradient fill, a faint grid and minimal labels.
 * Points with no value (null) are skipped. Hover, touch or the arrow keys (the chart is focusable) move a marker and
 * show the value; the last point is marked at rest. Screen readers get `summary`.
 * @param {{ points: { label: string, axisLabel?: string, value: number | null, detail?: string }[],
 *           unit?: string, summary: string, range?: [number, number] }} props
 *   `axisLabel` is the short x-axis text (empty string = no tick); `detail` a line under the value in the tooltip.
 */
export function AreaChart({ points, unit = '%', summary, range }) {
  const id = useId();
  const svgRef = useRef(null);
  const [lo, hi] = range ?? axisRange(points.map((p) => p.value));
  const step = (W - PAD.left - PAD.right) / Math.max(1, points.length - 1);
  const x = (i) => PAD.left + i * step;
  const y = (v) => PAD.top + (1 - (v - lo) / (hi - lo || 1)) * (H - PAD.top - PAD.bottom);
  const drawn = points.map((p, i) =>
    p.value === null || p.value === undefined ? null : { i, at: [x(i), y(p.value)] },
  );
  const real = drawn.filter(Boolean);
  const last = real.at(-1)?.i ?? null;
  const [active, setActive] = useState(null);
  const shown = active ?? last;

  const line = real.length > 1 ? smoothPath(real.map((d) => d.at)) : '';
  const area =
    real.length > 1 ? `${line} L${real.at(-1).at[0]},${H - PAD.bottom} L${real[0].at[0]},${H - PAD.bottom} Z` : '';
  const ticks = [0, 1, 2, 3, 4].map((k) => lo + ((hi - lo) * k) / 4);

  const pick = (clientX) => {
    const box = svgRef.current.getBoundingClientRect();
    const sx = ((clientX - box.left) / box.width) * W;
    let best = null;
    for (const d of real) if (!best || Math.abs(d.at[0] - sx) < Math.abs(best.at[0] - sx)) best = d;
    if (best) setActive(best.i);
  };
  const move = (delta) => {
    const index = real.findIndex((d) => d.i === shown);
    const next = real[Math.min(real.length - 1, Math.max(0, index + delta))];
    if (next) setActive(next.i);
  };

  const point = shown !== null ? drawn[shown] : null;
  return (
    <div className="relative">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className="block h-auto w-full touch-pan-y overflow-visible rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        role="img"
        aria-label={summary}
        tabIndex={real.length ? 0 : -1}
        onPointerMove={(e) => pick(e.clientX)}
        onPointerDown={(e) => pick(e.clientX)}
        onPointerLeave={() => setActive(null)}
        onBlur={() => setActive(null)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault();
            move(e.key === 'ArrowLeft' ? -1 : 1);
          }
        }}
      >
        <defs>
          <linearGradient id={`${id}-fill`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--color-grad-from)" stopOpacity="0.32" />
            <stop offset="1" stopColor="var(--color-pastel-1)" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={`${id}-line`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="var(--color-grad-to)" />
            <stop offset="1" stopColor="var(--color-grad-from)" />
          </linearGradient>
        </defs>
        {ticks.map((t, k) => (
          <g key={t}>
            <line
              x1={PAD.left}
              x2={W - PAD.right}
              y1={y(t)}
              y2={y(t)}
              stroke="var(--color-line)"
              strokeDasharray={k === 0 ? undefined : '3 4'}
            />
            <text x={PAD.left - 6} y={y(t) + 3} textAnchor="end" className="fill-ink-muted text-[9.5px] tabular-nums">
              {Math.round(t)}
              {unit}
            </text>
          </g>
        ))}
        {points.map((p, i) =>
          p.axisLabel === '' ? null : (
            <text key={p.label} x={x(i)} y={H - 6} textAnchor="middle" className="fill-ink-muted text-[9.5px]">
              {p.axisLabel ?? p.label}
            </text>
          ),
        )}
        {area && <path d={area} fill={`url(#${id}-fill)`} />}
        {line && <path d={line} fill="none" stroke={`url(#${id}-line)`} strokeWidth="2.2" strokeLinecap="round" />}
        {real.length <= 16 &&
          real.map((d) => (
            <circle
              key={d.i}
              cx={d.at[0]}
              cy={d.at[1]}
              r="2.4"
              fill="var(--color-surface)"
              stroke="var(--color-grad-from)"
              strokeWidth="1.4"
            />
          ))}
        {point && (
          <g aria-hidden="true">
            <line
              x1={point.at[0]}
              x2={point.at[0]}
              y1={PAD.top}
              y2={H - PAD.bottom}
              stroke="var(--color-grad-from)"
              strokeOpacity="0.35"
              strokeDasharray="3 3"
            />
            {/* A ring keeps pulsing out of the marker (Stage 19 motion; off with reduced motion). */}
            <circle cx={point.at[0]} cy={point.at[1]} r="4.5" fill="var(--color-fill)" className="marker-pulse" />
            <circle
              cx={point.at[0]}
              cy={point.at[1]}
              r="4.5"
              fill="var(--color-fill)"
              stroke="var(--color-surface)"
              strokeWidth="2"
            />
          </g>
        )}
      </svg>
      {point && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute z-10 -translate-y-[calc(100%+10px)] ${point.at[0] / W > 0.8 ? '-translate-x-[90%]' : point.at[0] / W < 0.2 ? '-translate-x-[10%]' : '-translate-x-1/2'} rounded-lg bg-ink px-2 py-1 text-center text-caption leading-tight whitespace-nowrap text-surface shadow-[0_6px_16px_var(--color-glass-shadow)]`}
          style={{ left: `${(point.at[0] / W) * 100}%`, top: `${(point.at[1] / H) * 100}%` }}
        >
          <span className="block text-overline opacity-80">{points[shown].label}</span>
          <span className="block font-bold tabular-nums">
            {points[shown].value}
            {unit}
          </span>
          {points[shown].detail && <span className="block text-overline opacity-80">{points[shown].detail}</span>}
        </div>
      )}
    </div>
  );
}
