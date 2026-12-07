import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { ProgressRing } from './ProgressRing.jsx';

const clockFormat = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' });

/** The time now, ticking every second (tabular digits so nothing jumps). Screen readers skip it (aria-hidden). */
function LiveClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <span aria-hidden="true" className="font-mono tabular-nums">
      {clockFormat.format(now)}
    </span>
  );
}

/**
 * Stage 20 (mockup v2): a flat panel (20px corners, hairline, deep soft shadow) with a mono uppercase eyebrow line
 * (live dot, date, clock) and the greeting in Bricolage Grotesque; no washes.
 *
 * The first block of a dashboard (Stage 18E, light since 18F): a bright card with soft pastel washes drifting
 * inside, a faint dot grid and a light sweep, a live clock with a pulsing dot, the greeting, one headline sentence built
 * from real numbers, small stats and a ring that fills to the main percentage. `actions` holds controls (entity
 * switcher …). Motion stops with reduced motion or paused animations.
 * @param {{ eyebrow: string, title: string, subtitle?: string, headline?: import('react').ReactNode,
 *           stats?: { label: string, value: import('react').ReactNode }[],
 *           ring?: { value: number | null, label: string }, actions?: import('react').ReactNode }} props
 */
export function DashboardHero({ eyebrow, title, subtitle, headline, stats = [], ring, actions }) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      aria-label="Overview"
      className="rounded-[20px] border border-line bg-surface p-5 text-ink shadow-[0_14px_34px_-22px_var(--color-glass-shadow)] sm:p-7"
    >
      <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] font-medium tracking-[0.1em] text-ink-faint uppercase">
            <span className="inline-flex items-center gap-2">
              <span className="live-dot" aria-hidden="true" />
              Live
            </span>
            <span>{eyebrow}</span>
            <LiveClock />
          </p>
          <h1 className="mt-2.5 font-heading text-[clamp(24px,3vw,32px)] leading-[1.15] font-bold tracking-[-0.035em] text-ink">
            {title}
          </h1>
          {subtitle && <p className="mt-1 text-small text-ink-muted">{subtitle}</p>}
          {headline && <p className="mt-3 max-w-[62ch] text-body font-medium text-ink">{headline}</p>}
          {stats.length > 0 && (
            <dl className="mt-4 flex flex-wrap gap-2">
              {stats.map((stat) => (
                <div key={stat.label} className="rounded-[12px] border border-line bg-surface-alt px-3 py-1.5">
                  <dt className="text-overline font-medium tracking-wider text-ink-muted uppercase">{stat.label}</dt>
                  <dd className="font-mono text-body font-semibold text-ink">{stat.value}</dd>
                </div>
              ))}
            </dl>
          )}
          {actions && <div className="mt-4 flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
        {ring && (
          <ProgressRing
            value={ring.value}
            label={ring.label}
            size={132}
            stroke={10}
            track="stroke-surface-alt"
            className="self-center text-ink"
          />
        )}
      </div>
    </motion.section>
  );
}
