import { Activity } from 'lucide-react';

/**
 * OlivePulse logo: an amber circle with the pulse and the name (Amendment 7.2-B).
 * @param {{ subtitle?: boolean }} props  subtitle = "by OliveSoft" under the name (sign-in pages)
 */
export function Brand({ subtitle = false }) {
  return (
    <span className="flex items-center gap-2">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-fill text-on-fill">
        <Activity size={17} strokeWidth={2.25} aria-hidden="true" />
      </span>
      <span className="leading-tight">
        <span className="block font-heading text-heading font-semibold tracking-tight text-ink">
          OlivePulse<span className="font-mono font-normal text-primary">_</span>
        </span>
        {subtitle && <span className="block font-mono text-overline text-ink-muted">by OliveSoft</span>}
      </span>
    </span>
  );
}
