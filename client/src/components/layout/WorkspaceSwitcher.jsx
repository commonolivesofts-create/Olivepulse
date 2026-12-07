import { useCallback, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { Icon } from '../ui/Icon.jsx';
import { APP_START } from './appChoice.js';
import { APPS } from './navItems.js';
import { setAppPanel } from './useAppPanel.js';

/** Mockup order: Attendance first, then Tasks. Alt+1 / Alt+2 pick them. */
const ORDER = ['hrms', 'tasks'];
const ICONS = { hrms: 'fingerprint', tasks: 'view_kanban' };

/**
 * [ Attendance & HR | Task Operations ] in the header (Stage 20, mockup v2), for people who have both workspaces.
 * The selected option sits on a pill in the workspace accent (lime / violet) that slides across with a small
 * overshoot; switching changes the accent and opens that workspace's start page (on Home it stays on Home, which
 * swaps the dashboard). Buttons with aria-pressed in a labelled group. Short labels on phones.
 * @param {{ app: 'tasks' | 'hrms', all: object[] }} props  `all` the pages this person may open (from useNav)
 */
export function WorkspaceSwitcher({ app, all }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const options = ORDER.map((value) => APPS.find((a) => a.value === value));
  const index = Math.max(0, ORDER.indexOf(app));

  const choose = useCallback(
    (value) => {
      if (value === app) return;
      setAppPanel(value);
      if (pathname === '/') return;
      const start = APP_START[value];
      navigate(all.some((item) => item.to === start) ? start : '/');
    },
    [app, pathname, navigate, all],
  );

  // Alt+1 / Alt+2 (⌥1 / ⌥2 on a Mac). `code` is used because Alt changes `key` on a Mac.
  useEffect(() => {
    const onKey = (event) => {
      if (!event.altKey || event.ctrlKey || event.metaKey) return;
      const n = { Digit1: 0, Digit2: 1 }[event.code];
      if (n === undefined) return;
      event.preventDefault();
      choose(ORDER[n]);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [choose]);

  return (
    <div
      role="group"
      aria-label="Workspace"
      title="Alt+1 · Alt+2"
      className="relative grid w-[340px] max-w-full shrink grid-cols-2 rounded-[14px] border border-line bg-surface p-1 max-sm:w-auto"
    >
      <span
        aria-hidden="true"
        className="op-switch-pill absolute top-1 bottom-1 left-1 w-[calc((100%-8px)/2)] rounded-[10px] bg-fill shadow-[0_8px_22px_-8px_var(--color-fill)]"
        style={{ transform: `translateX(${index * 100}%)` }}
      />
      {options.map((option, i) => {
        const active = option.value === app;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            aria-keyshortcuts={`Alt+${i + 1}`}
            onClick={() => choose(option.value)}
            className={`relative z-[1] flex h-[34px] items-center justify-center gap-[7px] overflow-hidden rounded-[10px] px-3 text-[13px] font-semibold whitespace-nowrap transition-colors duration-300 max-sm:h-touch focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink ${
              active ? 'text-on-fill' : 'text-ink-muted hover:text-ink'
            }`}
          >
            <Icon name={ICONS[option.value]} size={19} />
            <span className="max-sm:hidden">{option.label}</span>
            <span className="sm:hidden">{option.short}</span>
          </button>
        );
      })}
    </div>
  );
}
