import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { motion } from 'framer-motion';
import { ChevronDown, Search, X } from 'lucide-react';
import { ICON } from '../ui/iconSizes.js';
import { Brand } from './Brand.jsx';
import { iconButton } from './shellStyles.js';
import { useNav } from './useNav.js';

/*
 * The phone menu (Stage 18B list, only below 1024px since Stage 18I — wide screens use the top navigation). One level
 * of single links under section headings (sidebar.js places the pages). Sections fold open and closed; the section of
 * the current page always opens. Folded sections are remembered in this browser only (storage can be blocked).
 */
const CLOSED_KEY = 'olivepulse.sidebar.closedSections';

function readJson(key, fallback) {
  try {
    const value = window.localStorage.getItem(key);
    return value === null ? fallback : JSON.parse(value);
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Not remembered in this browser; still works for this visit.
  }
}

/** Which sections are folded shut, remembered per browser; the section of the current page is opened. */
function useClosedSections(sectionKey) {
  const [closed, setClosed] = useState(() => new Set(readJson(CLOSED_KEY, [])));
  const [openedFor, setOpenedFor] = useState(null);
  // Moving to a page in a folded section opens it (adjusting state during render, as React recommends instead
  // of an effect). Saved with the next fold or unfold.
  if (sectionKey !== openedFor) {
    setOpenedFor(sectionKey);
    if (sectionKey && closed.has(sectionKey)) {
      const next = new Set(closed);
      next.delete(sectionKey);
      setClosed(next);
    }
  }
  const toggle = (key) =>
    setClosed((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      writeJson(CLOSED_KEY, [...next]);
      return next;
    });
  return [closed, toggle];
}

/**
 * One page (Stage 18F): a 36px link (44px on phones) with its icon in a small soft box. The current page has a
 * light accent background that slides between links (Framer Motion layoutId), an accent icon box and a dot.
 */
function SidebarLink({ item, active, collapsed, onNavigate, markerId }) {
  const Icon = item.icon;
  return (
    <Link
      to={item.to}
      aria-current={active ? 'page' : undefined}
      aria-label={collapsed ? item.label : undefined}
      title={collapsed ? item.label : undefined}
      onClick={onNavigate}
      className={`group relative flex h-[36px] items-center gap-2.5 rounded-xl transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary max-lg:h-touch ${
        collapsed ? 'justify-center px-0' : 'pr-2.5 pl-1.5'
      } ${active ? 'font-semibold text-ink' : 'font-medium text-ink hover:bg-surface-alt'}`}
    >
      {active && (
        <motion.span
          layoutId={markerId}
          aria-hidden="true"
          className="absolute inset-0 rounded-xl border border-primary/15 bg-primary-soft"
        />
      )}
      <span
        className={`relative flex size-[26px] shrink-0 items-center justify-center rounded-lg transition-colors ${
          active
            ? 'bg-fill text-on-fill shadow-[0_2px_6px_-2px_var(--color-glass-shadow)]'
            : 'bg-surface-alt text-ink-muted group-hover:text-ink'
        }`}
      >
        <Icon size={ICON.inline} aria-hidden="true" />
      </span>
      {!collapsed && <span className="relative flex-1 truncate">{item.label}</span>}
      {active && !collapsed && <span aria-hidden="true" className="relative size-1.5 rounded-full bg-primary" />}
    </Link>
  );
}

/** The sections and their links. `collapsed` = icons only (headings become thin dividers, nothing folds). */
function SidebarSections({ collapsed = false, onNavigate, markerId }) {
  const { sections, sectionKey, activePath } = useNav();
  const [closed, toggle] = useClosedSections(sectionKey);
  const baseId = useId();
  return (
    <ul className="flex flex-col gap-4">
      {sections.map((section) => {
        const open = collapsed || !closed.has(section.key);
        const listId = `${baseId}-${section.key}`;
        return (
          <li key={section.key}>
            {collapsed ? (
              <div className="mx-auto mb-1.5 h-px w-6 bg-line" aria-hidden="true" />
            ) : (
              <button
                type="button"
                aria-expanded={open}
                aria-controls={listId}
                onClick={() => toggle(section.key)}
                className="group mb-0.5 flex h-[26px] w-full items-center gap-1 rounded-lg px-2.5 text-overline font-semibold tracking-wider text-ink-muted uppercase transition-colors hover:text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary max-lg:h-touch"
              >
                <span className="flex-1 text-left">{section.label}</span>
                <ChevronDown
                  size={ICON.inline}
                  aria-hidden="true"
                  className={`transition-transform ${open ? '' : '-rotate-90'}`}
                />
              </button>
            )}
            {open && (
              <ul id={listId} className="flex flex-col gap-0.5" aria-label={collapsed ? section.label : undefined}>
                {section.items.map((item) => (
                  <li key={item.to}>
                    <SidebarLink
                      item={item}
                      active={item.to === activePath}
                      collapsed={collapsed}
                      onNavigate={onNavigate}
                      markerId={markerId}
                    />
                  </li>
                ))}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * The menu as a slide-in panel below 1024px (Stage 18I: the only place the grouped list is shown; wide screens use
 * the top navigation), opened by the header's ☰ button. A native modal <dialog>:
 * the focus stays inside, Escape or a click on the dimmed page closes it, and the focus goes back to the ☰ button.
 * Rendered only while open.
 * "Search pages" at the top closes the menu and opens the command palette (Stage 18I).
 * @param {{ onClose: () => void, onOpenPalette: () => void }} props
 */
export function MobileSidebar({ onClose, onOpenPalette }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement;
    dialog.showModal();
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected && document.activeElement === document.body) {
        opener.focus();
      }
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label="Menu"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === ref.current) onClose();
      }}
      className="m-0 mr-auto h-dvh max-h-none w-[280px] max-w-[88vw] rounded-r-3xl border-r border-line bg-surface p-0 text-ink open:animate-dialog-in backdrop:bg-scrim/50 backdrop:animate-fade-in"
    >
      <div className="flex h-full flex-col">
        <div className="flex h-[56px] shrink-0 items-center gap-1.5 border-b border-line px-2">
          <button type="button" onClick={onClose} aria-label="Close menu" className={iconButton()}>
            <X size={ICON.feature} aria-hidden="true" />
          </button>
          <Brand />
        </div>
        <div className="shrink-0 px-2 pt-3">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenPalette();
            }}
            className="flex h-touch w-full items-center gap-2.5 rounded-xl border border-line bg-surface-alt px-3 text-ink-muted transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <Search className="size-4" aria-hidden="true" />
            Search pages
          </button>
        </div>
        <nav aria-label="Main" className="flex-1 overflow-y-auto px-2 py-3">
          <SidebarSections onNavigate={onClose} markerId="sidebar-active-mobile" />
        </nav>
      </div>
    </dialog>
  );
}
