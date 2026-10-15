/**
 * Message shown when a list has nothing to show.
 * @param {{ icon?: import('react').ElementType, title: string, children?: import('react').ReactNode, action?: import('react').ReactNode }} props
 */
export function EmptyState({ icon: Icon, title, children, action }) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
      {Icon && <Icon size={28} strokeWidth={1.5} className="text-ink-muted" aria-hidden="true" />}
      <p className="font-medium text-ink">{title}</p>
      {children && <p className="max-w-sm text-ink-muted">{children}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
