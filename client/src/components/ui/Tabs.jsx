import { NavLink } from 'react-router';

/**
 * Row of page-level tabs that are links (each tab has its own URL, e.g. My tasks / Team tasks). Pills like the top
 * bar: the current tab is amber (Stage 5G). Scrolls sideways inside itself on narrow screens instead of widening
 * the page.
 * @param {{ label: string, items: { to: string, label: string, end?: boolean }[], className?: string }} props
 *   `label` names the tab row for screen readers.
 */
export function Tabs({ label, items, className = '' }) {
  return (
    <nav aria-label={label} className={`-mx-1 overflow-x-auto px-1 py-1 ${className}`}>
      <ul className="flex min-w-max gap-1">
        {items.map((item) => (
          <li key={item.to}>
            <NavLink
              to={item.to}
              end={item.end ?? true}
              className={({ isActive }) =>
                `flex h-item items-center rounded-full border px-3.5 font-medium whitespace-nowrap transition-colors max-sm:h-touch focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary ${
                  isActive
                    ? 'border-transparent bg-primary-soft text-primary'
                    : 'border-line bg-surface text-ink-muted hover:border-line-strong hover:text-ink'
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
