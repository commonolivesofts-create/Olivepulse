import { useId } from 'react';
import { NavLink } from 'react-router';
import { motion } from 'framer-motion';

/**
 * Row of page-level tabs that are links (each tab has its own URL, e.g. My tasks / Team tasks). Stage 19: pill tabs
 * in a frosted bar; the current tab sits on a white pill with an accent label, and the pill slides to it (Framer Motion
 * layoutId, spring 400/30; instant with reduced motion). 32px high (44px on phones). Scrolls sideways inside itself
 * on narrow screens instead of widening the page.
 * @param {{ label: string, items: { to: string, label: string, end?: boolean }[], className?: string }} props
 *   `label` names the tab row for screen readers.
 */
export function Tabs({ label, items, className = '' }) {
  const markerId = useId();
  return (
    <nav aria-label={label} className={`max-w-full overflow-x-auto ${className}`}>
      <ul className="glass inline-flex min-w-max gap-0.5 rounded-2xl p-1">
        {items.map((item) => (
          <li key={item.to}>
            <NavLink
              to={item.to}
              end={item.end ?? true}
              className={({ isActive }) =>
                `relative flex h-item items-center rounded-xl px-3.5 text-small whitespace-nowrap transition-colors max-sm:h-touch focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary ${
                  isActive
                    ? 'font-semibold text-primary'
                    : 'font-medium text-ink-muted hover:bg-surface-alt/70 hover:text-ink'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <motion.span
                      layoutId={`tabs-${markerId}`}
                      transition={{ type: 'spring', stiffness: 400, damping: 30 }}
                      aria-hidden="true"
                      className="absolute inset-0 rounded-xl bg-surface shadow-[0_2px_8px_var(--color-glass-shadow)]"
                    />
                  )}
                  <span className="relative">{item.label}</span>
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
