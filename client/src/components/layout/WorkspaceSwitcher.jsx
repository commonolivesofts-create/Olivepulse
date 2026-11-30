import { useLocation, useNavigate } from 'react-router';
import { motion } from 'framer-motion';
import { CalendarClock, ListChecks } from 'lucide-react';
import { APP_START } from './appChoice.js';
import { APPS } from './navItems.js';
import { setAppPanel } from './useAppPanel.js';

const ICONS = { tasks: ListChecks, hrms: CalendarClock };

/**
 * [ Task Operations | Attendance & HR ] in the header (Stage 18B), for Admins who have both apps. The selected
 * option sits on a sliding white pill (Stage 18F) (Framer Motion layoutId, spring 400/30); switching changes
 * the accent, the sidebar and opens that app's start page without a page reload — on Home it stays on Home, which
 * swaps its dashboard (Stage 18D). Buttons with aria-pressed in a
 * labelled group, like Segmented. Short labels on phones.
 * @param {{ app: 'tasks' | 'hrms', all: object[] }} props  `all` the pages this person may open (from useNav)
 */
export function WorkspaceSwitcher({ app, all }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  return (
    <div
      role="group"
      aria-label="Workspace"
      className="inline-flex shrink-0 rounded-full border border-line bg-surface-alt p-0.5"
    >
      {APPS.map((option) => {
        const active = option.value === app;
        const Icon = ICONS[option.value];
        return (
          <motion.button
            key={option.value}
            type="button"
            aria-pressed={active}
            whileTap={{ scale: 0.98 }}
            onClick={() => {
              if (active) return;
              setAppPanel(option.value);
              if (pathname === '/') return;
              const start = APP_START[option.value];
              navigate(all.some((item) => item.to === start) ? start : '/');
            }}
            className={`relative flex h-segment items-center gap-1.5 rounded-full px-3 text-small font-semibold whitespace-nowrap transition-colors max-sm:h-touch focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary ${
              active ? 'text-primary' : 'text-ink-muted hover:text-ink'
            }`}
          >
            {active && (
              <motion.span
                layoutId="workspace-pill"
                aria-hidden="true"
                className="absolute inset-0 rounded-full bg-surface shadow-[0_1px_3px_var(--color-glass-shadow),0_4px_10px_-4px_var(--color-glass-shadow)]"
              />
            )}
            <Icon aria-hidden="true" className="relative size-3.5" />
            <span className="relative max-sm:hidden">{option.label}</span>
            <span className="relative sm:hidden">{option.short}</span>
          </motion.button>
        );
      })}
    </div>
  );
}
