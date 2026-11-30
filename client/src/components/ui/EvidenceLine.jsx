import { Link } from 'react-router';

/**
 * Where a number or a finding comes from (Grove, Stage 16C; from Concept B): a small monospace line under an
 * insight, a forecast or a check, e.g. "attendance_days · Support · 20 working days". With `to`, a "See the rows"
 * link opens the records behind it. Every insight shows one, so nothing is claimed without its source.
 * @param {{ children: import('react').ReactNode, to?: string }} props
 */
export function EvidenceLine({ children, to }) {
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-caption">
      <span className="rounded-sm bg-surface-alt px-1.5 py-px font-mono text-ink-muted">{children}</span>
      {to && (
        <Link
          to={to}
          className="font-semibold text-primary underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          See the rows
        </Link>
      )}
    </p>
  );
}
