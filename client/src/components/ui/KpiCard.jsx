import { useEffect } from 'react';
import { Link } from 'react-router';
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from 'framer-motion';
import { ICON } from './iconSizes.js';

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

const TILES = {
  brand: 'bg-brand-gradient text-on-fill',
  success: 'border border-success-line bg-success-soft text-success-text',
  warning: 'border border-warning-line bg-warning-soft text-warning-text',
  danger: 'border border-danger-line bg-danger-soft text-danger-text',
  neutral: 'border border-neutral-line bg-neutral-soft text-neutral-text',
};
const VALUE = {
  brand: 'text-ink',
  success: 'text-ink',
  warning: 'text-warning-text',
  danger: 'text-danger-text',
  neutral: 'text-ink',
};

/**
 * KPI card (Stage 18C): label, a big tabular number that counts up, an icon tile and an optional hint line or small
 * breakdown below. A faint workspace-colour glow sits in the corner (`kpi-mesh`); it lifts slightly on hover and
 * fades in on scroll. `to` makes the whole card a link to the list it counts (decision D-11). Only real numbers —
 * when a value is unknown pass `value={null}` and it shows "—" (no placeholder data).
 * `tone` colours the icon tile; warning/danger also colour a non-zero value (e.g. overdue).
 * @param {{ label: string, value: number | null, suffix?: string, format?: (n: number) => string,
 *           icon?: import('react').ElementType, tone?: keyof TILES, hint?: import('react').ReactNode,
 *           to?: string, children?: import('react').ReactNode, className?: string }} props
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
}) {
  const valueTone = value ? VALUE[tone] : 'text-ink';
  return (
    <div
      className={`scroll-reveal kpi-mesh group relative flex flex-col rounded-xl border border-line bg-surface p-4 transition-[border-color,transform] duration-200 hover:-translate-y-0.5 hover:border-line-strong motion-reduce:hover:translate-y-0 ${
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
          <span className={`flex size-[28px] shrink-0 items-center justify-center rounded-lg ${TILES[tone]}`}>
            <Icon size={ICON.inline} aria-hidden="true" />
          </span>
        )}
      </div>
      <p className={`mt-1 font-mono text-kpi font-semibold tracking-tight tabular-nums ${valueTone}`}>
        {value === null || value === undefined ? (
          <span aria-label="Not available">—</span>
        ) : (
          <AnimatedNumber value={value} format={format} />
        )}
        {suffix && value !== null && value !== undefined && (
          <span className="ml-0.5 text-heading font-medium text-ink-muted">{suffix}</span>
        )}
      </p>
      {hint && <p className="mt-1 text-caption text-ink-muted">{hint}</p>}
      {children && <div className="relative mt-3">{children}</div>}
    </div>
  );
}

/** Row of KPI cards: 1 column on phones, 2 from 640px, 4 from 1280px. */
export function KpiGrid({ children, className = '' }) {
  return <div className={`grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4 ${className}`}>{children}</div>;
}
