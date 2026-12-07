import { LoaderCircle } from './symbols.jsx';
import { Skeleton } from './Skeleton.jsx';
import { ICON } from './iconSizes.js';

const WIDTHS = ['w-3/5', 'w-2/5', 'w-1/2', 'w-1/3', 'w-2/3'];

/**
 * Loading placeholder (Stage 18G: a shimmering skeleton instead of a spinning icon). Every page that waits for data
 * uses this, so the whole app shows content-shaped rows while loading. Screen readers hear `label` ("Loading…")
 * through role="status". `rows` sets how many list rows the placeholder draws.
 * @param {{ label?: string, className?: string, rows?: number }} props
 */
export function Spinner({ label = 'Loading…', className = '', rows = 4 }) {
  return (
    <div role="status" className={`flex flex-col gap-2.5 ${className}`}>
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={`row-${i}`} className="flex items-center gap-3" aria-hidden="true">
          <Skeleton className="size-8 shrink-0 rounded-xl" />
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <Skeleton className={`h-3.5 ${WIDTHS[i % WIDTHS.length]}`} />
            <Skeleton className={`h-2.5 ${WIDTHS[(i + 2) % WIDTHS.length]} opacity-70`} />
          </div>
          <Skeleton className="hidden h-6 w-16 shrink-0 rounded-full sm:block" />
        </div>
      ))}
    </div>
  );
}

/**
 * A whole page while its code downloads (Stage 18G): a title, a row of cards and a list card, in the shape most
 * pages have, so opening a page never shows an empty screen.
 */
export function PageSkeleton() {
  return (
    <div role="status" className="flex flex-col gap-5">
      <span className="sr-only">Loading…</span>
      <div className="flex flex-col gap-2" aria-hidden="true">
        <Skeleton className="h-3 w-28" />
        <Skeleton className="h-7 w-64" />
        <Skeleton className="h-3.5 w-96 max-w-full" />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="glass flex flex-col gap-3 rounded-2xl p-5">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-7 w-16" />
            <Skeleton className="h-8 w-full rounded-xl" />
          </div>
        ))}
      </div>
      <div className="glass rounded-2xl p-5" aria-hidden="true">
        <Skeleton className="mb-4 h-4 w-40" />
        <Spinner rows={6} label="" />
      </div>
    </div>
  );
}

/** Whole-window loading while the app starts (checking the session): the logo pulse and a label. */
export function FullPageSpinner({ label }) {
  return (
    <div className="flex min-h-screen items-center justify-center">
      <div role="status" className="flex items-center gap-2 text-ink-muted">
        <LoaderCircle size={ICON.nav} className="animate-spin text-primary" aria-hidden="true" />
        <span>{label}</span>
      </div>
    </div>
  );
}
