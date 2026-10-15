import { CircleCheck, CircleX, CircleHelp, LoaderCircle } from 'lucide-react';

const STATUS_STYLES = {
  up: { label: 'Connected', icon: CircleCheck, className: 'bg-success-soft text-success' },
  down: { label: 'Not reachable', icon: CircleX, className: 'bg-danger-soft text-danger' },
  unknown: { label: 'Unknown', icon: CircleHelp, className: 'bg-warning-soft text-warning' },
  checking: { label: 'Checking…', icon: LoaderCircle, className: 'bg-info-soft text-info' },
};

/**
 * One line in a status list: icon + name + description on the left, status pill on the right.
 * @param {{ icon: import('react').ElementType, name: string, description: string, status: keyof STATUS_STYLES, extra?: string }} props
 */
export function StatusRow({ icon: Icon, name, description, status, extra }) {
  const style = STATUS_STYLES[status] ?? STATUS_STYLES.unknown;
  const StatusIcon = style.icon;

  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-md border border-line bg-surface-alt text-ink-muted">
        <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-medium text-ink">{name}</p>
        <p className="truncate text-[13px] text-ink-muted">{description}</p>
      </div>
      {extra && <span className="hidden text-[13px] text-ink-muted tabular-nums sm:inline">{extra}</span>}
      <span
        className={`inline-flex items-center gap-1.5 rounded-sm px-2 py-1 text-[13px] font-medium ${style.className}`}
      >
        <StatusIcon
          size={14}
          strokeWidth={2}
          aria-hidden="true"
          className={status === 'checking' ? 'animate-spin' : undefined}
        />
        {style.label}
      </span>
    </li>
  );
}
