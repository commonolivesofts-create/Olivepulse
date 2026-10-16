import { NavLink } from 'react-router';

/**
 * Row of page-level tabs that are links (each tab has its own URL, e.g. My tasks / Team tasks).
 * Scrolls sideways inside itself on narrow screens instead of widening the page.
 * @param {{ label: string, items: { to: string, label: string, end?: boolean }[], className?: string }} props
 *   `label` names the tab row for screen readers.
 */
export function Tabs({ label, items, className = '' }) {
  return (
    <nav aria-label={label} className={`overflow-x-auto border-b border-line ${className}`}>
      <ul className="flex min-w-max gap-1">
        {items.map((item) => (
          <li key={item.to}>
            <NavLink
              to={item.to}
              end={item.end ?? true}
              className={({ isActive }) =>
                `-mb-px flex h-control items-center border-b-2 px-3 font-medium whitespace-nowrap transition-colors max-sm:h-touch focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary ${
                  isActive ? 'border-primary text-primary' : 'border-transparent text-ink-muted hover:text-ink'
                }`
              }
            >
              {item.label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
