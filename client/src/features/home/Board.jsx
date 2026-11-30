import { ICON } from '../../components/ui/iconSizes.js';

/** The card surface shared by panes and their loading placeholders. */
export const CARD = 'scroll-reveal rounded-xl border border-line bg-surface';

/**
 * A group of related cards on a dashboard (Stage 18D): a heading for the group, then the cards side by side with a
 * 12px gap. Cards share the width equally; one someone may not see simply leaves the others more room.
 * `gridClassName` can set other columns on wide screens (e.g. a wide chart beside a narrow pane).
 * @param {{ title: string, description?: string, minPane?: number, gridClassName?: string,
 *           children: import('react').ReactNode }} props
 */
export function Board({ title, description, minPane = 320, gridClassName = '', children }) {
  return (
    <section aria-label={title}>
      <header className="mb-2 flex items-baseline gap-3 px-0.5">
        <h2 className="text-body font-semibold text-ink">{title}</h2>
        {description && <p className="truncate text-small text-ink-muted">{description}</p>}
      </header>
      <div
        className={`grid gap-3 ${gridClassName}`}
        style={{ gridTemplateColumns: `repeat(auto-fit, minmax(min(100%, ${minPane}px), 1fr))` }}
      >
        {children}
      </div>
    </section>
  );
}

/**
 * A card inside a Board (Stage 18D): the same props as Panel (title, description, icon, actions, body padding) —
 * 8px corners, hairline border, icon in a tinted tile, fades in on scroll.
 */
export function Pane({
  title,
  description,
  icon: Icon,
  actions,
  children,
  className = '',
  bodyClassName = 'px-4 pb-4',
}) {
  return (
    <div className={`${CARD} flex min-w-0 flex-col ${className}`}>
      {(title || actions) && (
        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 px-4 pt-4 pb-3">
          <div className="flex min-w-0 items-center gap-2.5">
            {Icon && (
              <span className="flex size-[26px] shrink-0 items-center justify-center rounded-md bg-primary-soft text-primary">
                <Icon size={ICON.inline} aria-hidden="true" />
              </span>
            )}
            <div className="min-w-0">
              <h3 className="text-small font-semibold text-ink">{title}</h3>
              {description && <p className="text-caption text-ink-muted">{description}</p>}
            </div>
          </div>
          {actions}
        </div>
      )}
      <div className={`min-w-0 flex-1 ${bodyClassName}`}>{children}</div>
    </div>
  );
}
