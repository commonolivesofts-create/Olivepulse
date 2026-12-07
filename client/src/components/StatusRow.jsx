import { CircleCheck, CircleX, CircleHelp, LoaderCircle } from './ui/symbols.jsx';
import { ICON } from './ui/iconSizes.js';

const STATUS_STYLES = {
  up: { label: 'Connected', icon: CircleCheck, className: 'border-success/25 bg-success-soft text-success-text' },
  down: { label: 'Not reachable', icon: CircleX, className: 'border-danger/25 bg-danger-soft text-danger-text' },
  unknown: { label: 'Unknown', icon: CircleHelp, className: 'border-warning/25 bg-warning-soft text-warning-text' },
  checking: { label: 'Checking…', icon: LoaderCircle, className: 'border-info/25 bg-info-soft text-info' },
};

/**
 * One line in a status list: icon tile + name + description on the left, status pill on the right.
 * @param {{ icon: import('react').ElementType, name: string, description: string, status: keyof STATUS_STYLES,
 *           extra?: string, label?: string }} props  `label` replaces the status word (e.g. "Running").
 */
export function StatusRow({ icon: Icon, name, description, status, extra, label }) {
  const style = STATUS_STYLES[status] ?? STATUS_STYLES.unknown;
  const StatusIcon = style.icon;

  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-alt text-ink-muted">
        <Icon size={ICON.nav} aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-medium text-ink">{name}</p>
        <p className="truncate text-small text-ink-muted">{description}</p>
      </div>
      {extra && <span className="hidden text-small text-ink-muted tabular-nums sm:inline">{extra}</span>}
      <span
        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-overline font-medium ${style.className}`}
      >
        <StatusIcon
          size={ICON.inline}
          aria-hidden="true"
          className={status === 'checking' ? 'animate-spin' : undefined}
        />
        {label ?? style.label}
      </span>
    </li>
  );
}
