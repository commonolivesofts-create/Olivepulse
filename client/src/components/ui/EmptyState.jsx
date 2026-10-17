import { ICON } from './iconSizes.js';

/**
 * Message shown when a list has nothing to show.
 * @param {{ icon?: import('react').ElementType, title: string, children?: import('react').ReactNode, action?: import('react').ReactNode }} props
 */
export function EmptyState({ icon: Icon, title, children, action }) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
      {Icon && (
        <span className="mb-1 flex size-11 items-center justify-center rounded-lg bg-surface-alt text-ink-muted">
          <Icon size={ICON.feature} aria-hidden="true" />
        </span>
      )}
      <p className="font-heading text-heading font-semibold text-ink">{title}</p>
      {children && <p className="max-w-sm text-ink-muted">{children}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
