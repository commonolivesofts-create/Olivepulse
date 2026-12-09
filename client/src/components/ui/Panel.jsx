import { renderIcon } from './renderIcon.jsx';

/**
 * Stage 20 (mockup v2): a flat panel - 20px corners, hairline border, a deep soft shadow; title Geist 600 15px with
 * the description muted below; an optional icon in a 30px tile. `icon` is a Material Symbols name or an icon
 * component from symbols.jsx.
 *
 * Card (Stage 19): 16px corners, frosted glass with a soft shadow, a borderless header (bold title, optional icon in a tinted
 * tile. It fades in as it scrolls into view (`scroll-reveal`, CSS only, off with reduced motion). `.op-card` is
 * kept only for its focus rule (an open dropdown inside sits above the next card).
 * @param {{ title?: string, description?: string, icon?: import('react').ElementType, actions?: import('react').ReactNode,
 *           children: import('react').ReactNode, className?: string, bodyClassName?: string }} props
 */
export function Panel({
  title,
  description,
  icon,
  actions,
  children,
  className = '',
  bodyClassName = 'px-[22px] pt-4 pb-5',
  style,
}) {
  return (
    <section
      style={style}
      className={`op-card scroll-reveal rounded-[20px] border border-line bg-surface shadow-[0_14px_34px_-22px_var(--color-glass-shadow)] transition-colors hover:border-line-strong ${className}`}
    >
      {(title || actions) && (
        <header className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2 px-[22px] pt-5 pb-0">
          <div className="flex min-w-0 items-center gap-2.5">
            {icon && (
              <span className="flex size-[30px] shrink-0 items-center justify-center rounded-[9px] bg-surface-alt text-primary">
                {renderIcon(icon, { size: 18 })}
              </span>
            )}
            <div className="min-w-0">
              {title && (
                <h2 className="font-sans text-[15px] leading-tight font-semibold tracking-normal text-ink">{title}</h2>
              )}
              {description && <p className="mt-1 text-[12.5px] leading-snug text-ink-muted">{description}</p>}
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
