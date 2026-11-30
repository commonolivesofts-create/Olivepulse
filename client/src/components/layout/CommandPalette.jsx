import { useEffect, useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { ArrowLeftRight, CornerDownLeft, Moon, Pause, Play, Search, Sun } from 'lucide-react';
import { useTheme } from '../../hooks/useTheme.js';
import { motionPaused, setMotionPaused } from '../../lib/motion.js';
import { APP_START } from './appChoice.js';
import { APPS } from './navItems.js';
import { setAppPanel } from './useAppPanel.js';
import { useNav } from './useNav.js';

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

/** The search box of the top bar: opens the command palette and shows its shortcut (Ctrl K, ⌘ K on a Mac). */
export function SearchButton({ onOpen }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-keyshortcuts={isMac ? 'Meta+K' : 'Control+K'}
      className="flex h-control w-[260px] items-center gap-2 rounded-sm border border-line bg-surface-alt pr-1.5 pl-2.5 text-ink-muted transition-colors hover:border-line-strong hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    >
      <Search aria-hidden="true" />
      <span className="flex-1 text-left">Search or jump to…</span>
      <kbd className="rounded-sm border border-line bg-surface px-1.5 py-0.5 text-overline leading-none text-ink-muted">
        {isMac ? '⌘ K' : 'Ctrl K'}
      </kbd>
    </button>
  );
}

/**
 * Ctrl K command palette: type to find a page and press Enter to open it. Lists only the pages this person may
 * open (the same list as the menu), plus quick actions: switch the theme and, for Admins with both apps, switch the
 * workspace (Stage 18B) and pause or resume the moving background effects (Stage 18E). A combobox with a listbox in a native <dialog>:
 * focus stays inside, ↑ ↓ move, Enter opens, Escape closes and gives the focus back.
 * Rendered only while open (each opening starts empty).
 * @param {{ onClose: () => void }} props
 */
export function CommandPalette({ onClose }) {
  const { all, app, canSwitchApp } = useNav();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const ref = useRef(null);
  const listId = useId();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);

  useEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement;
    dialog.showModal();
    return () => {
      // Back to where the person was — unless a page change already moved the focus to the new page.
      if (opener instanceof HTMLElement && opener.isConnected && document.activeElement === document.body) {
        opener.focus();
      }
    };
  }, []);

  const themeAction = {
    to: '#theme',
    label: `Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`,
    section: 'Action',
    icon: theme === 'dark' ? Sun : Moon,
  };
  const otherApp = APPS.find((option) => option.value !== app);
  const workspaceAction = canSwitchApp
    ? { to: '#workspace', label: `Switch to ${otherApp.label}`, section: 'Action', icon: ArrowLeftRight }
    : null;
  const paused = motionPaused();
  const motionAction = {
    to: '#motion',
    label: paused ? 'Resume animations' : 'Pause animations',
    section: 'Action',
    icon: paused ? Play : Pause,
  };
  const actions = [...(workspaceAction ? [workspaceAction] : []), themeAction, motionAction];
  const words = query.trim().toLowerCase();
  const results = [...all, ...actions].filter(
    (item) => !words || `${item.label} ${item.section}`.toLowerCase().includes(words),
  );
  const index = Math.min(active, Math.max(0, results.length - 1));

  const choose = (item) => {
    if (!item) return;
    onClose();
    if (item === themeAction) toggleTheme();
    else if (item === motionAction) setMotionPaused(!paused);
    else if (item === workspaceAction) {
      setAppPanel(otherApp.value);
      const start = APP_START[otherApp.value];
      navigate(all.some((page) => page.to === start) ? start : '/');
    } else navigate(item.to);
  };

  const onKeyDown = (event) => {
    const count = Math.max(1, results.length);
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((index + 1) % count);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((index - 1 + count) % count);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      choose(results[index]);
    }
  };

  // Keep the highlighted option in view while moving with the arrow keys.
  useEffect(() => {
    document.getElementById(`${listId}-${index}`)?.scrollIntoView?.({ block: 'nearest' });
  }, [index, listId]);

  return (
    <dialog
      ref={ref}
      aria-label="Go to a page"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === ref.current) onClose();
      }}
      className="mx-auto mt-[12vh] w-[calc(100%-1.5rem)] max-w-lg overflow-hidden op-float rounded-3xl border border-line bg-raised p-0 text-ink open:animate-dialog-in backdrop:bg-scrim/50 backdrop:animate-fade-in"
    >
      <div className="flex items-center gap-2.5 border-b border-line px-4">
        <Search size={17} className="shrink-0 text-ink-muted" aria-hidden="true" />
        {/* The input keeps the focus; the highlight moves with aria-activedescendant (combobox pattern). */}
        <input
          autoFocus
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={results[index] ? `${listId}-${index}` : undefined}
          aria-label="Search pages"
          placeholder="Go to a page…"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          className="h-14 min-w-0 flex-1 bg-transparent text-body text-ink outline-none placeholder:text-ink-muted"
        />
        <kbd className="rounded-full border border-line bg-surface-alt px-1.5 py-0.5 text-overline text-ink-muted">
          Esc
        </kbd>
      </div>
      <ul id={listId} role="listbox" aria-label="Pages" className="max-h-[50vh] overflow-y-auto p-1.5">
        {results.map((item, i) => {
          const Icon = item.icon;
          const selected = i === index;
          return (
            <li
              key={item.to}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={selected}
              onPointerMove={() => setActive(i)}
              onClick={() => choose(item)}
              className={`flex h-10 cursor-pointer items-center gap-3 rounded-full px-3 max-sm:h-touch ${
                selected ? 'bg-primary-soft text-primary' : 'text-ink'
              }`}
            >
              <Icon aria-hidden="true" className={selected ? 'text-primary' : 'text-ink-muted'} />
              <span className="flex-1 truncate">{item.label}</span>
              <span className="font-mono text-overline text-ink-muted">{item.section}</span>
              {selected && <CornerDownLeft size={14} aria-hidden="true" />}
            </li>
          );
        })}
      </ul>
      {results.length === 0 && (
        <p role="status" className="px-4 pb-6 text-center text-ink-muted">
          No page matches “{query.trim()}”.
        </p>
      )}
      <p className="flex gap-4 border-t border-line px-4 py-2.5 font-mono text-overline text-ink-muted max-sm:hidden">
        <span>↑↓ move</span>
        <span>Enter open</span>
        <span>Esc close</span>
      </p>
    </dialog>
  );
}
