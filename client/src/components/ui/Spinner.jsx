import { LoaderCircle } from 'lucide-react';
import { ICON } from './iconSizes.js';

/** Loading indicator with an accessible label. */
export function Spinner({ label = 'Loading…', className = '' }) {
  return (
    <div role="status" className={`flex items-center gap-2 text-ink-muted ${className}`}>
      <LoaderCircle size={ICON.nav} className="animate-spin text-primary" aria-hidden="true" />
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
