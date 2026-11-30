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
 * The first block of a dashboard (Stage 18E): a dark banner in both themes with the workspace's aurora drifting
 * inside, a dot grid and a light sweep, a live clock with a pulsing dot, the greeting, one headline sentence built
 * from real numbers, small stats and a ring that fills to the main percentage. Controls placed in `actions`
 * (entity switcher …) get the dark-band colours (`op-onrail`). Motion stops with reduced motion or paused animations.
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
      className="hero-surface hero-shine op-onrail glow-border-live rounded-2xl p-5 text-on-rail sm:p-6"
    >
      <div className="aurora-blob" aria-hidden="true" />
      <div className="aurora-blob" aria-hidden="true" />
      <div className="aurora-blob" aria-hidden="true" />

      <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-caption font-medium text-on-rail-muted">
            <span className="inline-flex items-center gap-2">
              <span className="live-dot" aria-hidden="true" />
              Live
            </span>
            <span>{eyebrow}</span>
            <LiveClock />
          </p>
          <h1 className="mt-2 text-[26px] leading-tight font-bold tracking-tight text-on-rail sm:text-[30px]">
            {title}
          </h1>
          {subtitle && <p className="mt-1 text-small text-on-rail-muted">{subtitle}</p>}
          {headline && <p className="mt-3 max-w-[62ch] text-body font-medium text-on-rail">{headline}</p>}
          {stats.length > 0 && (
            <dl className="mt-4 flex flex-wrap gap-2">
              {stats.map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-lg border border-on-rail/15 bg-on-rail/8 px-3 py-1.5 backdrop-blur-sm"
                >
                  <dt className="text-overline font-medium tracking-wider text-on-rail-muted uppercase">
                    {stat.label}
                  </dt>
                  <dd className="font-mono text-body font-semibold text-on-rail">{stat.value}</dd>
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
            track="stroke-on-rail/15"
            className="self-center text-on-rail"
          />
        )}
      </div>
    </motion.section>
  );
}
