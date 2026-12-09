/**
 * Stage 21G (mockup "Sprint board"): columns side by side with no box — a coloured dot, the name and a mono count
 * over the cards; cards are flat panels that lift on hover and rise in one after another. On narrow screens the board
 * scrolls sideways inside itself, never the page. Each column is a list that screen readers announce with its name
 * and count. The board can take the keyboard focus, so it can be scrolled with the arrow keys (WCAG 2.1.1).
 * @param {{ label: string, children: import('react').ReactNode }} props  `label` names the board.
 */
export function Board({ label, children }) {
  return (
    <section
      aria-label={label}
      tabIndex={0}
      className="overflow-x-auto rounded-2xl pb-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    >
      <div className="flex min-w-max items-start gap-3.5 lg:min-w-0">{children}</div>
    </section>
  );
}

/**
 * @param {{ title: string, count: number, children?: import('react').ReactNode, footer?: import('react').ReactNode,
 *           empty?: string, dot?: string }} props  `dot`: a background class for the status dot (e.g. 'bg-fill').
 */
export function BoardColumn({ title, count, children, footer, empty = 'Nothing here.', dot = 'bg-ink-faint' }) {
  const hasCards = Boolean(children) && (!Array.isArray(children) || children.length > 0);
  return (
    <div className="flex w-72 shrink-0 flex-col gap-2.5 lg:w-auto lg:min-w-0 lg:flex-1">
      <h2 className="flex items-center gap-2 px-1 pt-1 pb-0.5 font-sans text-[13px] font-semibold tracking-normal text-ink">
        <span aria-hidden="true" className={`size-[9px] rounded-full ${dot}`} />
        {title}
        <span className="font-mono text-[11px] font-medium text-ink-faint tabular-nums">{count}</span>
      </h2>
      {hasCards ? (
        <ul aria-label={`${title}, ${count}`} className="flex flex-col gap-2.5">
          {children}
        </ul>
      ) : (
        <p className="rounded-[14px] border border-dashed border-line-strong px-3 py-5 text-center text-small text-ink-muted">
          {empty}
        </p>
      )}
      {footer && <div className="px-1 text-small">{footer}</div>}
    </div>
  );
}

/** One card in a column: a flat panel (14px corners) that lifts on hover; `index` staggers its rise-in. */
export function BoardCard({ children, index = 0 }) {
  return (
    <li
      className="op-up flex flex-col gap-[11px] rounded-[14px] border border-line bg-surface p-[13px] shadow-[0_10px_24px_-20px_var(--color-glass-shadow)] transition-[transform,box-shadow,border-color] duration-300 hover:-translate-y-0.5 hover:border-line-strong hover:shadow-[0_16px_30px_-18px_var(--color-glass-shadow)] motion-reduce:hover:translate-y-0"
      style={{ animationDelay: `${Math.min(index, 12) * 40}ms` }}
    >
      {children}
    </li>
  );
}
