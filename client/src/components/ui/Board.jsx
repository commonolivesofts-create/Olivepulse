import { Badge } from './Badge.jsx';

/**
 * Columns side by side (e.g. tasks by status). On narrow screens the board scrolls sideways inside itself,
 * never the page. Each column is a list that screen readers announce with its name and count. The board can take
 * the keyboard focus, so it can be scrolled with the arrow keys (WCAG 2.1.1).
 * @param {{ label: string, children: import('react').ReactNode }} props  `label` names the board.
 */
export function Board({ label, children }) {
  return (
    <section
      aria-label={label}
      tabIndex={0}
      className="overflow-x-auto rounded-2xl pb-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    >
      <div className="flex min-w-max gap-3 lg:min-w-0">{children}</div>
    </section>
  );
}

/**
 * @param {{ title: string, count: number, children?: import('react').ReactNode, footer?: import('react').ReactNode,
 *           empty?: string }} props
 */
export function BoardColumn({ title, count, children, footer, empty = 'Nothing here.' }) {
  const hasCards = Boolean(children) && (!Array.isArray(children) || children.length > 0);
  return (
    <div className="flex w-72 shrink-0 flex-col rounded-2xl border border-line bg-surface-alt/60 lg:w-auto lg:min-w-0 lg:flex-1">
      <h2 className="flex items-center justify-between gap-2 border-b border-line px-3 py-2.5 font-semibold text-ink">
        {title}
        <Badge>{count}</Badge>
      </h2>
      {hasCards ? (
        <ul aria-label={`${title}, ${count}`} className="flex flex-col gap-2 p-2">
          {children}
        </ul>
      ) : (
        <p className="p-3 text-small text-ink-muted">{empty}</p>
      )}
      {footer && <div className="mt-auto border-t border-line px-3 py-2 text-small">{footer}</div>}
    </div>
  );
}

/** One card in a column: a bordered surface for a title line and small details. */
export function BoardCard({ children }) {
  return (
    <li className="rounded-xl border border-line bg-surface p-3 transition-colors hover:border-line-strong">
      {children}
    </li>
  );
}
