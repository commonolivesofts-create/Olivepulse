import { ICON } from '../../components/ui/iconSizes.js';

/**
 * One surface for a group of related panes (Home, redesign part 4): a heading for the group, then the panes side
 * by side, divided by hairlines instead of each sitting in its own card. Panes share the width equally; one
 * someone may not see simply leaves the others more room.
 * `gridClassName` can set other columns on wide screens (e.g. a wide chart beside a narrow pane).
 * @param {{ title: string, description?: string, minPane?: number, gridClassName?: string,
 *           children: import('react').ReactNode }} props
 */
export function Board({ title, description, minPane = 320, gridClassName = '', children }) {
  return (
    <section aria-label={title} className="op-board mb-6">
      <header className="mb-2.5 flex items-baseline gap-3 px-1">
        <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-ink">{title}</h2>
        {description && <p className="truncate text-small text-ink-muted">{description}</p>}
      </header>
      <div
        className={`op-board-grid grid gap-px overflow-hidden rounded-xl border border-line ${gridClassName}`}
        style={{ gridTemplateColumns: `repeat(auto-fit, minmax(min(100%, ${minPane}px), 1fr))` }}
      >
        {children}
      </div>
    </section>
  );
}

/**
 * A pane inside a Board: the same props as Panel (title, description, icon, actions, body padding), drawn
 * without a box of its own.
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
    <div className={`op-pane flex min-w-0 flex-col ${className}`}>
      {(title || actions) && (
        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 px-4 pt-4 pb-3">
          <div className="flex min-w-0 items-center gap-2.5">
            {Icon && (
              <span className="op-pane-icon flex size-7 shrink-0 items-center justify-center rounded-lg">
                <Icon size={ICON.inline} aria-hidden="true" />
              </span>
            )}
            <div className="min-w-0">
              <h3 className="text-[14px] font-semibold text-ink">{title}</h3>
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
