import { Activity } from 'lucide-react';

/**
 * OlivePulse logo (Stage 18B): a rounded tile in the workspace gradient with the pulse, and the name.
 * @param {{ subtitle?: boolean, compact?: boolean }} props  subtitle = "by OliveSoft" under the name (sign-in
 *   pages); compact = the tile only (collapsed sidebar)
 */
export function Brand({ subtitle = false, compact = false }) {
  return (
    <span className="flex items-center gap-2">
      <span className="flex size-[28px] shrink-0 items-center justify-center rounded-lg bg-brand-gradient text-on-fill">
        <Activity size={16} strokeWidth={2.25} aria-hidden="true" />
      </span>
      {!compact && (
        <span className="leading-tight">
          <span className="block font-heading text-body font-bold tracking-tight text-ink">OlivePulse</span>
          {subtitle && <span className="block font-mono text-overline text-ink-muted">by OliveSoft</span>}
        </span>
      )}
    </span>
  );
}
