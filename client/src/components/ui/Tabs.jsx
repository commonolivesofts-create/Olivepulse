import { useId } from 'react';
import { NavLink } from 'react-router';
import { motion } from 'framer-motion';

/**
 * Row of page-level tabs that are links (each tab has its own URL, e.g. My tasks / Team tasks). Stage 18C:
 * underline tabs on a hairline; the current tab is bold and the accent underline slides to it (Framer Motion
 * layoutId, spring 400/30; instant with reduced motion). 32px high (44px on phones). Scrolls sideways inside itself
 * on narrow screens instead of widening the page.
 * @param {{ label: string, items: { to: string, label: string, end?: boolean }[], className?: string }} props
 *   `label` names the tab row for screen readers.
 */
export function Tabs({ label, items, className = '' }) {
  const markerId = useId();
  return (
    <nav aria-label={label} className={`overflow-x-auto border-b border-line ${className}`}>
      <ul className="flex min-w-max gap-1">
        {items.map((item) => (
          <li key={item.to}>
            <NavLink
              to={item.to}
              end={item.end ?? true}
              className={({ isActive }) =>
                `relative -mb-px flex h-item items-center px-3 whitespace-nowrap transition-colors max-sm:h-touch focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary ${
                  isActive ? 'font-semibold text-ink' : 'font-medium text-ink-muted hover:text-ink'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {item.label}
                  {isActive && (
                    <motion.span
                      layoutId={`tabs-${markerId}`}
                      aria-hidden="true"
                      className="absolute inset-x-1 bottom-0 h-0.5 rounded-full bg-primary"
                    />
                  )}
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
