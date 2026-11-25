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
      <div className={`@container ${bodyClassName}`}>{children}</div>
    </section>
  );
}

/**
 * Label/value tiles on view pages (redesign 25 Nov 2026): the label sits small and muted above its value, and the
 * tiles flow into 1–4 columns depending on the card's width (container queries), so details use the space of a wide
 * screen instead of one long list. `wide: true` lets a long value (a description) take the whole row.
 * @param {{ items: { label: string, value: import('react').ReactNode, wide?: boolean }[] }} props
 */
export function DetailList({ items }) {
  return (
    <div className="@container">
      <dl className="grid grid-cols-1 gap-x-6 gap-y-4 @md:grid-cols-2 @3xl:grid-cols-3 @5xl:grid-cols-4">
        {items.map(({ label, value, wide }) => (
          <div key={label} className={`min-w-0 ${wide ? 'col-span-full' : ''}`}>
            <dt className="text-small text-ink-muted">{label}</dt>
            <dd className="mt-0.5 break-words text-ink">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
