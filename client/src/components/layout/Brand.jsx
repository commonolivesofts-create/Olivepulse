import { Activity } from 'lucide-react';

/** OlivePulse logo mark and name. */
export function Brand({ subtitle = true }) {
  return (
    <span className="flex items-center gap-2.5">
      <span className="flex size-8 items-center justify-center rounded-md bg-primary text-white">
        <Activity size={18} strokeWidth={2} aria-hidden="true" />
      </span>
      <span className="leading-tight">
        <span className="block text-[15px] font-semibold text-ink">OlivePulse</span>
        {subtitle && <span className="block text-[12px] text-ink-muted">by OliveSoft</span>}
      </span>
    </span>
  );
}
