import { APP_NAME, APP_TAGLINE } from '../../config/app.js';

/**
 * The logo (Stage 20, mockup v2): a 32px accent tile with a pulsing dot, then the app name from config/app.js in
 * Bricolage Grotesque with "Pulse" in the accent colour. Tile and colour follow the workspace accent.
 * @param {{ subtitle?: boolean, tagline?: boolean, compact?: boolean }} props  subtitle = "by OliveSoft" under the
 *   name (sign-in pages); tagline = the app tagline under the name; compact = the tile only
 */
export function Brand({ subtitle = false, tagline = false, compact = false }) {
  const split = APP_NAME.search(/Pulse$/);
  const first = split > 0 ? APP_NAME.slice(0, split).trim() : APP_NAME;
  const accent = split > 0 ? APP_NAME.slice(split) : '';
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <span className="flex size-[32px] shrink-0 items-center justify-center rounded-[10px] bg-fill transition-colors duration-500">
        <span className="op-logo-pulse size-[11px] rounded-full bg-app" />
      </span>
      {!compact && (
        <span className="min-w-0 leading-tight">
          <span className="block truncate font-heading text-[20px] leading-none font-bold tracking-[-0.03em] text-ink">
            {first}
            {accent && <span className="ml-[0.22em] text-primary">{accent}</span>}
          </span>
          {subtitle && <span className="mt-1 block font-mono text-overline text-ink-muted">by OliveSoft</span>}
          {tagline && (
            <span className="mt-1 block truncate text-overline font-medium text-ink-muted">{APP_TAGLINE}</span>
          )}
        </span>
      )}
    </span>
  );
}
