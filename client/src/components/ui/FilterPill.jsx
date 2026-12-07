import { X } from './symbols.jsx';

/**
 * A filter that is on, shown as a pill above a list (Grove, Stage 16C): "Status  Active  ×". The × removes it.
 * Shows what the list is limited to at a glance; the filter controls themselves stay in the FilterBar.
 * @param {{ label: string, value: string, onRemove?: () => void }} props
 */
export function FilterPill({ label, value, onRemove }) {
  return (
    <span className="inline-flex h-[28px] items-center gap-1.5 rounded-full border border-line-strong bg-surface pr-1 pl-3 text-caption text-ink-muted max-sm:h-touch">
      {label}
      <strong className="font-semibold text-ink">{value}</strong>
      {onRemove ? (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove filter ${label}: ${value}`}
          className="flex size-[22px] items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-surface-alt hover:text-ink focus-visible:outline-2 focus-visible:outline-primary max-sm:size-touch"
        >
          <X aria-hidden="true" className="size-3.5" />
        </button>
      ) : (
        <span className="w-2" aria-hidden="true" />
      )}
    </span>
  );
}
