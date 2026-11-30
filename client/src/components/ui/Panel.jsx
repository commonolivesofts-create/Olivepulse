import { ICON } from './iconSizes.js';

/**
 * Card (Stage 18C, glass since 18E): 8px corners, a see-through blurred glass surface with a light edge, a compact header with an optional icon in a tinted
 * tile. It fades in as it scrolls into view (`scroll-reveal`, CSS only, off with reduced motion). `.op-card` is
 * kept only for its focus rule (an open dropdown inside sits above the next card).
 * @param {{ title?: string, description?: string, icon?: import('react').ElementType, actions?: import('react').ReactNode,
 *           children: import('react').ReactNode, className?: string, bodyClassName?: string }} props
 */
export function Panel({ title, description, icon: Icon, actions, children, className = '', bodyClassName = 'p-4' }) {
  return (
    <section className={`op-card scroll-reveal glass rounded-2xl ${className}`}>
      {(title || actions) && (
        <header className="flex min-h-[44px] flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-line px-4 py-2">
          <div className="flex min-w-0 items-center gap-2.5">
            {Icon && (
              <span className="flex size-[26px] shrink-0 items-center justify-center rounded-md bg-primary-soft text-primary">
                <Icon size={ICON.inline} aria-hidden="true" />
              </span>
            )}
            <div className="min-w-0">
              {title && <h2 className="text-small font-semibold text-ink">{title}</h2>}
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
