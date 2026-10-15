/**
 * Bordered, shadowless content section with an optional header.
 * @param {{ title?: string, description?: string, actions?: import('react').ReactNode,
 *           children: import('react').ReactNode, className?: string, bodyClassName?: string }} props
 */
export function Panel({ title, description, actions, children, className = '', bodyClassName = 'p-4' }) {
  return (
    <section className={`rounded-lg border border-line bg-surface ${className}`}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
          <div className="min-w-0">
            {title && <h2 className="font-semibold text-ink">{title}</h2>}
            {description && <p className="text-[13px] text-ink-muted">{description}</p>}
          </div>
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={bodyClassName}>{children}</div>
    </section>
  );
}

/**
 * Label/value rows, e.g. on profile pages.
 * @param {{ items: { label: string, value: import('react').ReactNode }[] }} props
 */
export function DetailList({ items }) {
  return (
    <dl className="divide-y divide-line">
      {items.map(({ label, value }) => (
        <div key={label} className="grid gap-1 py-2.5 first:pt-0 last:pb-0 sm:grid-cols-3 sm:gap-4">
          <dt className="text-ink-muted">{label}</dt>
          <dd className="text-ink sm:col-span-2">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
