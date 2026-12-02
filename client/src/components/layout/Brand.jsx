import { Activity } from 'lucide-react';
import { APP_NAME, APP_TAGLINE } from '../../config/app.js';

/**
 * The logo (Stage 19): a rounded tile with the brand gradient and the pulse, and the app name from config/app.js.
 * @param {{ subtitle?: boolean, tagline?: boolean, compact?: boolean }} props  subtitle = "by OliveSoft" under the
 *   name (sign-in pages); tagline = the app tagline under the name (sidebar); compact = the tile only
 */
export function Brand({ subtitle = false, tagline = false, compact = false }) {
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <span className="flex size-[32px] shrink-0 items-center justify-center rounded-xl bg-fill bg-[image:linear-gradient(135deg,var(--color-grad-from),var(--color-fill-hover))] text-on-fill shadow-[0_4px_12px_color-mix(in_srgb,var(--color-fill)_30%,transparent)]">
        <Activity size={17} strokeWidth={2.25} aria-hidden="true" />
      </span>
      {!compact && (
        <span className="min-w-0 leading-tight">
          <span className="block truncate font-heading text-[17px] font-extrabold tracking-tight text-ink">
            {APP_NAME}
          </span>
          {subtitle && <span className="block font-mono text-overline text-ink-muted">by OliveSoft</span>}
          {tagline && <span className="block truncate text-overline font-medium text-ink-muted">{APP_TAGLINE}</span>}
        </span>
      )}
    </span>
  );
}
