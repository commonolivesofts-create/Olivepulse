import { Link } from 'react-router';
import { AnimatedNumber } from './KpiCard.jsx';
import { Skeleton } from './Skeleton.jsx';

/* Segment shades on the accent: the dark on-fill colour at falling strengths (no new colours needed). */
const SHADES = [100, 55, 32, 16];

/**
 * The headline tile of a dashboard (Stage 20, mockup v2 "Present right now" / "Open tasks"): the workspace accent as
 * the background with dark text, two faint rings in the corner, a label with a small chip, a very large number (with
 * an optional "/ total"), a segmented bar of the parts and a legend with their counts. Real numbers only: pass
 * `value={null}` while loading.
 * @param {{ label: string, chip?: string, value: number | null, total?: number | null, to?: string,
 *           parts?: { key: string, label: string, value: number }[] }} props
 */
export function HeroStat({ label, chip, value, total, to, parts = [] }) {
  const sum = parts.reduce((s, p) => s + p.value, 0);
  const shown = parts.map((p, i) => ({ ...p, shade: SHADES[Math.min(i, SHADES.length - 1)] }));
  return (
    <div className="op-hero-stat scroll-reveal relative flex flex-col gap-3.5 overflow-hidden rounded-[20px] bg-fill px-[22px] py-5 text-on-fill transition-colors duration-500 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-ink">
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -top-[90px] -right-[70px] size-[240px] rounded-full border border-on-fill/20"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -top-[50px] -right-[30px] size-[160px] rounded-full border border-on-fill/20"
      />
      <div className="relative flex items-center justify-between gap-3 text-[13px] font-semibold">
        {to ? (
          <Link to={to} className="after:absolute after:inset-0 focus-visible:outline-none">
            {label}
          </Link>
        ) : (
          <span>{label}</span>
        )}
        {chip && (
          <span className="rounded-full bg-on-fill/12 px-2 py-[5px] font-mono text-[11px] leading-none font-medium">
            {chip}
          </span>
        )}
      </div>
      <p className="relative flex items-baseline gap-2">
        {value === null || value === undefined ? (
          <Skeleton className="h-[54px] w-28 rounded-xl bg-on-fill/15" />
        ) : (
          <span className="font-heading text-[60px] leading-[0.9] font-bold tracking-[-0.04em] tabular-nums">
            <AnimatedNumber value={value} />
          </span>
        )}
        {total !== null && total !== undefined && value !== null && value !== undefined && (
          <span className="font-mono text-[18px] font-medium tabular-nums opacity-60">/ {total}</span>
        )}
      </p>
      {sum > 0 && (
        <>
          <div className="relative flex h-2.5 gap-[3px] overflow-hidden rounded-full" aria-hidden="true">
            {shown
              .filter((p) => p.value > 0)
              .map((p) => (
                <span
                  key={p.key}
                  className="op-grow-x h-full rounded-full"
                  style={{
                    width: `${(p.value / sum) * 100}%`,
                    background: `color-mix(in srgb, var(--color-on-fill) ${p.shade}%, transparent)`,
                  }}
                />
              ))}
          </div>
          <ul className="relative flex flex-wrap gap-x-3.5 gap-y-1.5">
            {shown.map((p) => (
              <li key={p.key} className="flex items-center gap-1.5 text-[11.5px] font-medium">
                <span
                  aria-hidden="true"
                  className="size-2 rounded-[3px]"
                  style={{ background: `color-mix(in srgb, var(--color-on-fill) ${p.shade}%, transparent)` }}
                />
                {p.label}
                <span className="font-mono tabular-nums opacity-70">{p.value}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/** The dashboard KPI row (mockup): the hero a little wider, then three cards; 2 columns below 1180px, 1 on phones. */
export function HeroKpiRow({ children }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 min-[1180px]:grid-cols-[minmax(0,1.35fr)_repeat(3,minmax(0,1fr))]">
      {children}
    </div>
  );
}
