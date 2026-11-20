import { ICON } from './iconSizes.js';

/**
 * Bordered content section with softly rounded corners and a soft resting shadow (styles/index.css, .op-card), an optional header and a
 * round icon badge.
 * @param {{ title?: string, description?: string, icon?: import('react').ElementType, actions?: import('react').ReactNode,
 *           children: import('react').ReactNode, className?: string, bodyClassName?: string }} props
 */
export function Panel({ title, description, icon: Icon, actions, children, className = '', bodyClassName = 'p-4' }) {
  return (
    <section className={`op-card rounded-2xl border border-line bg-surface ${className}`}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            {Icon && (
              <span className="op-card-icon flex size-8 shrink-0 items-center justify-center rounded-lg">
                <Icon size={ICON.nav} aria-hidden="true" />
              </span>
            )}
            <div className="min-w-0">
              {title && <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-ink">{title}</h2>}
              {description && <p className="mt-0.5 text-small text-ink-muted">{description}</p>}
            </div>
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={bodyClassName}>{children}</div>
    </section>
  );
}

/**
 * Label/value rows, e.g. on profile pages. Labels are smaller and muted so the values stand out.
 * @param {{ items: { label: string, value: import('react').ReactNode }[] }} props
 */
export function DetailList({ items }) {
  return (
    <dl className="divide-y divide-line">
      {items.map(({ label, value }) => (
        <div key={label} className="grid gap-1 py-2.5 first:pt-0 last:pb-0 sm:grid-cols-3 sm:gap-4">
          <dt className="text-small text-ink-muted sm:pt-px">{label}</dt>
          <dd className="text-ink sm:col-span-2">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
