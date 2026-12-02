import { useEffect } from 'react';
import { Link } from 'react-router';
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from 'framer-motion';
import { ArrowDownRight, ArrowRight, ArrowUpRight } from 'lucide-react';
import { ICON } from './iconSizes.js';
import { Sparkline } from './Sparkline.jsx';

const decimalsOf = (n) => (Number.isInteger(n) ? 0 : Math.min(2, String(n).split('.')[1]?.length ?? 0));
const defaultFormat = (decimals) => (n) =>
  n.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

/**
 * A number that counts up to its value when it appears and glides to a new value when it changes (Framer Motion,
 * 0.8s). With reduced motion it simply shows the value. Screen readers get the final value at once (the moving
 * digits are aria-hidden), so nothing is read out mid-count.
 * @param {{ value: number, format?: (n: number) => string }} props
 */
export function AnimatedNumber({ value, format }) {
  const reduce = useReducedMotion();
  const decimals = decimalsOf(value);
  const fmt = format ?? defaultFormat(decimals);
  const motionValue = useMotionValue(reduce ? value : 0);
  const text = useTransform(motionValue, (n) => fmt(decimals === 0 ? Math.round(n) : n));
  useEffect(() => {
    if (reduce) {
      motionValue.set(value);
      return undefined;
    }
    const controls = animate(motionValue, value, { duration: 0.8, ease: [0.22, 1, 0.36, 1] });
    return () => controls.stop();
  }, [motionValue, value, reduce]);
  return (
    <>
      <motion.span aria-hidden="true">{text}</motion.span>
      <span className="sr-only">{fmt(value)}</span>
    </>
  );
}

/* Stage 19: a solid gradient tile with a soft glow in the tone's colour (the icon is decorative; the label carries
   the meaning). */
const TILES = {
  brand:
    'bg-[linear-gradient(135deg,var(--color-grad-from),var(--color-fill-hover))] text-on-fill shadow-[0_8px_18px_color-mix(in_srgb,var(--color-grad-from)_38%,transparent)]',
  success:
    'bg-[linear-gradient(135deg,var(--color-chart-success),var(--color-success))] text-on-fill shadow-[0_8px_18px_color-mix(in_srgb,var(--color-chart-success)_38%,transparent)]',
  warning:
    'bg-[linear-gradient(135deg,var(--color-peach),var(--color-chart-warning))] text-on-fill shadow-[0_8px_18px_color-mix(in_srgb,var(--color-chart-warning)_38%,transparent)]',
  danger:
    'bg-[linear-gradient(135deg,var(--color-blush),var(--color-chart-danger))] text-on-fill shadow-[0_8px_18px_color-mix(in_srgb,var(--color-chart-danger)_38%,transparent)]',
  neutral:
    'bg-[linear-gradient(135deg,var(--color-lilac),var(--color-chart-leave))] text-on-fill shadow-[0_8px_18px_color-mix(in_srgb,var(--color-chart-leave)_38%,transparent)]',
};
const VALUE = {
  brand: 'text-ink',
  success: 'text-ink',
  warning: 'text-warning-text',
  danger: 'text-danger-text',
  neutral: 'text-ink',
};

/**
 * Change chip: "+12% vs last week" with an arrow. Green when the change is good (`goodWhen` up or down), red when
 * bad, grey when flat.
 * @param {{ value: number, unit?: string, goodWhen?: 'up'|'down', label?: string }} props
 */
export function DeltaChip({ value, unit = '%', goodWhen = 'up', label = 'vs last week' }) {
  let Icon = ArrowRight;
  let tone = 'border-neutral-line bg-neutral-soft text-neutral-text';
  if (value !== 0) {
    const good = value > 0 === (goodWhen === 'up');
    Icon = value > 0 ? ArrowUpRight : ArrowDownRight;
    tone = good
      ? 'border-success-line bg-success-soft text-success-text'
      : 'border-danger-line bg-danger-soft text-danger-text';
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-caption text-ink-muted">
      <span
        className={`inline-flex items-center gap-0.5 rounded-full border px-1.5 py-px font-semibold tabular-nums ${tone}`}
      >
        <Icon className="size-3" aria-hidden="true" />
        {value > 0 ? '+' : ''}
        {value}
        {unit}
      </span>
      {label}
    </span>
  );
}

/**
 * KPI card (Stage 18C, glass and trends since 18E): label, a big tabular number that counts up, an icon tile and an optional hint line or small
 * breakdown below. Glass surface with a faint workspace-colour glow (`kpi-mesh`); on hover it lifts and a gradient
 * border runs around it. `series` draws a self-drawing sparkline of the recent values; `delta` a change chip. `to` makes the whole card a link to the list it counts (decision D-11). Only real numbers —
 * when a value is unknown pass `value={null}` and it shows "—" (no placeholder data).
 * `tone` colours the icon tile; warning/danger also colour a non-zero value (e.g. overdue).
 * @param {{ label: string, value: number | null, suffix?: string, format?: (n: number) => string,
 *           icon?: import('react').ElementType, tone?: keyof TILES, hint?: import('react').ReactNode,
 *           to?: string, children?: import('react').ReactNode, className?: string, series?: (number|null)[],
 *           delta?: { value: number, unit?: string, goodWhen?: 'up'|'down', label?: string } }} props
 */
export function KpiCard({
  label,
  value,
  suffix,
  format,
  icon: Icon,
  tone = 'brand',
  hint,
  to,
  children,
  className = '',
  series,
  delta,
}) {
  const valueTone = value ? VALUE[tone] : 'text-ink';
  return (
    <div
      className={`scroll-reveal glass lift kpi-mesh glow-border group relative flex flex-col overflow-hidden rounded-2xl p-5 ${
        to
          ? 'has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-primary'
          : ''
      } ${className}`}
    >
      <div className="flex items-start justify-between gap-3">
        <p className="text-caption font-medium text-ink-muted">
          {to ? (
            <Link to={to} className="after:absolute after:inset-0 focus-visible:outline-none">
              {label}
            </Link>
          ) : (
            label
          )}
        </p>
        {Icon && (
          <span
            className={`flex size-[40px] shrink-0 items-center justify-center rounded-xl transition-transform group-hover:scale-105 ${TILES[tone]}`}
          >
            <Icon size={ICON.inline} aria-hidden="true" />
          </span>
        )}
      </div>
      <p className={`mt-1 text-[28px] leading-tight font-extrabold tracking-tight tabular-nums ${valueTone}`}>
        {value === null || value === undefined ? (
          <span aria-label="Not available">—</span>
        ) : (
          <AnimatedNumber value={value} format={format} />
        )}
        {suffix && value !== null && value !== undefined && (
          <span className="ml-0.5 text-heading font-medium text-ink-muted">{suffix}</span>
        )}
      </p>
      {delta && (
        <p className="mt-1.5">
          <DeltaChip {...delta} />
        </p>
      )}
      {hint && <p className="mt-1 text-caption text-ink-muted">{hint}</p>}
      {series && (
        <div className="mt-auto pt-3">
          <Sparkline values={series} />
        </div>
      )}
      {children && <div className="relative mt-3">{children}</div>}
    </div>
  );
}

/** Row of KPI cards: 1 column on phones, 2 from 640px, 4 from 1280px. */
export function KpiGrid({ children, className = '' }) {
  return <div className={`grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4 ${className}`}>{children}</div>;
}
