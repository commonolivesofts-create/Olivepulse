import { useId } from 'react';
import { NavLink } from 'react-router';
import { motion } from 'framer-motion';

/**
 * Stage 20: underlined tabs on a hairline (like the header navigation): the current tab in ink with a 2px accent
 * line that slides to it.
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
      <ul className="inline-flex min-w-max gap-0.5 border-b border-line">
        {items.map((item) => (
          <li key={item.to}>
            <NavLink
              to={item.to}
              end={item.end ?? true}
              className={({ isActive }) =>
                `relative flex h-[38px] items-center rounded-t-[10px] px-3 text-[13.5px] font-medium whitespace-nowrap transition-colors max-sm:h-touch focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary ${
                  isActive ? 'text-ink' : 'text-ink-muted hover:text-ink'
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
                      className="absolute inset-x-0 -bottom-px h-[2px] rounded-full bg-fill"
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
