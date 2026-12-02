import { useEffect, useState } from 'react';
import { Link } from 'react-router';

const R = 46;
const C = 2 * Math.PI * R;
const GAP = 2.2; // px of track between segments

/** Share of the total as "12.5%" (one decimal), or "0%" when there is nothing. */
const shareOf = (value, total) => (total > 0 ? `${((value / total) * 100).toFixed(1)}%` : '0%');

/**
 * Donut chart with the total in the centre and a legend of counts and percentages (Stage 19). Segments use fixed
 * series tokens (--color-chart-*), so a status has the same colour on every chart. Each arc grows into place and
 * glides when the values change (CSS; instant with reduced motion). A legend row links to its list when `to` is set.
 * Screen readers get one sentence with every value (the drawing itself is hidden).
 * @param {{ segments: { key: string, label: string, value: number, color: string, to?: string }[],
 *           centerLabel: string, total?: number, footer?: import('react').ReactNode }} props
 *   `total` defaults to the sum of the segments.
 */
export function DonutChart({ segments, centerLabel, total, footer }) {
  const sum = total ?? segments.reduce((s, seg) => s + seg.value, 0);
  const shown = segments.filter((seg) => seg.value > 0);
  // Start empty, then fill (a transition needs a first frame to start from).
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setDrawn(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  // Each arc starts where the previous ones end (running total of their full lengths).
  const arcs = shown.map((seg, index) => {
    const full = sum > 0 ? (seg.value / sum) * C : 0;
    const offset = shown.slice(0, index).reduce((at, prev) => at + (sum > 0 ? (prev.value / sum) * C : 0), 0);
    return { ...seg, length: Math.max(0, full - (shown.length > 1 ? GAP : 0)), offset };
  });

  return (
    <div className="flex flex-wrap items-center gap-4">
      <div
        role="img"
        aria-label={`${centerLabel}: ${sum}. ${segments.map((s) => `${s.label} ${s.value}`).join(', ')}.`}
        className="relative size-[118px] shrink-0"
      >
        <svg viewBox="0 0 120 120" className="size-full -rotate-90" aria-hidden="true">
          <circle cx="60" cy="60" r={R} fill="none" stroke="var(--color-chart-track)" strokeWidth="15" />
          {arcs.map((arc) => (
            <circle
              key={arc.key}
              cx="60"
              cy="60"
              r={R}
              fill="none"
              stroke={arc.color}
              strokeWidth="15"
              strokeDasharray={`${drawn ? arc.length : 0} ${C}`}
              strokeDashoffset={-arc.offset}
              className="transition-[stroke-dasharray,stroke-dashoffset] duration-700 ease-[cubic-bezier(0.2,0.7,0.2,1)] motion-reduce:transition-none"
            />
          ))}
        </svg>
        {/* A soft halo keeps pulsing out of the centre (Stage 19 motion; off with reduced motion). */}
        <span
          aria-hidden="true"
          className="halo-pulse pointer-events-none absolute inset-[22px] rounded-full bg-primary-soft"
        />
        <div aria-hidden="true" className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-[26px] leading-none font-extrabold text-ink tabular-nums">{sum}</span>
          <span className="mt-1 text-caption text-ink-muted">{centerLabel}</span>
        </div>
      </div>
      <div className="min-w-[150px] flex-1">
        <ul className="flex flex-col gap-2">
          {segments.map((seg) => {
            const content = (
              <>
                <span
                  aria-hidden="true"
                  className="size-2.5 shrink-0 rounded-[3px]"
                  style={{ background: seg.color }}
                />
                <span className="flex-1 truncate">{seg.label}</span>
                <span className="font-bold text-ink tabular-nums">
                  {seg.value}
                  <span className="ml-1 font-medium text-ink-muted">({shareOf(seg.value, sum)})</span>
                </span>
              </>
            );
            return (
              <li key={seg.key} className="text-small text-ink">
                {seg.to ? (
                  <Link
                    to={seg.to}
                    className="-mx-1 flex items-center gap-2 rounded-md px-1 transition-colors hover:bg-surface-alt focus-visible:outline-2 focus-visible:outline-primary"
                  >
                    {content}
                  </Link>
                ) : (
                  <span className="flex items-center gap-2">{content}</span>
                )}
              </li>
            );
          })}
        </ul>
        {footer && <div className="mt-2.5">{footer}</div>}
      </div>
    </div>
  );
}
