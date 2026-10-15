import { LoaderCircle } from 'lucide-react';

/** Loading indicator with an accessible label. */
export function Spinner({ label = 'Loading…', className = '' }) {
  return (
    <div role="status" className={`flex items-center gap-2 text-ink-muted ${className}`}>
      <LoaderCircle size={18} strokeWidth={2} className="animate-spin" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

/** Centered spinner for whole-page loading. */
export function FullPageSpinner({ label }) {
  return (
    <div className="flex min-h-screen items-center justify-center">
      <Spinner label={label} />
    </div>
  );
}
