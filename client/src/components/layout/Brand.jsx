import { Activity } from 'lucide-react';
import { ICON } from '../ui/iconSizes.js';

/**
 * OlivePulse logo mark and name.
 * @param {{ subtitle?: boolean, onDark?: boolean }} props  onDark = on the deep-ink sidebar
 */
export function Brand({ subtitle = true, onDark = false }) {
  return (
    <span className="flex items-center gap-2.5">
      <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-white">
        <Activity size={ICON.nav} strokeWidth={2} aria-hidden="true" />
      </span>
      <span className="leading-tight">
        <span className={`block font-heading text-heading font-semibold ${onDark ? 'text-white' : 'text-ink'}`}>
          OlivePulse
        </span>
        {subtitle && (
          <span className={`block text-overline ${onDark ? 'text-side-muted' : 'text-ink-muted'}`}>by OliveSoft</span>
        )}
      </span>
    </span>
  );
}
