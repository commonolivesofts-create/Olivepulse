import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { motion } from 'framer-motion';
import { ChevronDown, PanelLeftClose, PanelLeftOpen, X } from 'lucide-react';
import { ICON } from '../ui/iconSizes.js';
import { Brand } from './Brand.jsx';
import { iconButton } from './shellStyles.js';
import { useNav } from './useNav.js';

/*
 * Stage 18B sidebar. One level of single links under section headings (sidebar.js places the pages). Sections fold
 * open and closed; the section of the current page always opens. On wide screens (≥ 1024px) it stays on the left and
 * can collapse to icons; on smaller screens the header's ☰ button opens the same list in a slide-in panel.
 * Both preferences are remembered in this browser only (storage can be blocked: then they simply reset).
 */
const COLLAPSED_KEY = 'olivepulse.sidebar.collapsed';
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

/** One page: a single 32px link (44px on phones) with its icon. The current page has the sliding accent marker. */
function SidebarLink({ item, active, collapsed, onNavigate, markerId }) {
  const Icon = item.icon;
  return (
    <Link
      to={item.to}
      aria-current={active ? 'page' : undefined}
      aria-label={collapsed ? item.label : undefined}
      title={collapsed ? item.label : undefined}
      onClick={onNavigate}
      className={`relative flex h-[32px] items-center gap-2.5 rounded-sm transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary max-lg:h-touch ${
        collapsed ? 'justify-center px-0' : 'px-2.5'
      } ${active ? 'font-semibold text-primary' : 'font-medium text-ink hover:bg-surface-alt'}`}
    >
      {active && (
        <motion.span layoutId={markerId} aria-hidden="true" className="absolute inset-0 rounded-sm bg-primary-soft" />
      )}
      {active && !collapsed && (
        <motion.span
          layoutId={`${markerId}-bar`}
          aria-hidden="true"
          className="absolute top-1.5 bottom-1.5 left-0 w-[3px] rounded-full bg-primary"
        />
      )}
      <Icon
        size={ICON.control}
        aria-hidden="true"
        className={`relative shrink-0 ${active ? 'text-primary' : 'text-ink-muted'}`}
      />
      {!collapsed && <span className="relative truncate">{item.label}</span>}
    </Link>
  );
}

/** The sections and their links. `collapsed` = icons only (headings become thin dividers, nothing folds). */
function SidebarSections({ collapsed = false, onNavigate, markerId }) {
  const { sections, sectionKey, activePath } = useNav();
  const [closed, toggle] = useClosedSections(sectionKey);
  const baseId = useId();
  return (
    <ul className="flex flex-col gap-3">
      {sections.map((section) => {
        const open = collapsed || !closed.has(section.key);
        const listId = `${baseId}-${section.key}`;
        return (
          <li key={section.key}>
            {collapsed ? (
              <div className="mx-auto mb-1 h-px w-6 bg-line" aria-hidden="true" />
            ) : (
              <button
                type="button"
                aria-expanded={open}
                aria-controls={listId}
                onClick={() => toggle(section.key)}
                className="group flex h-[24px] w-full items-center gap-1 rounded-sm px-2.5 text-overline font-bold tracking-wider text-ink-muted uppercase transition-colors hover:text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary max-lg:h-touch"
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
              <ul id={listId} className="flex flex-col gap-px" aria-label={collapsed ? section.label : undefined}>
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

/** The sidebar on wide screens: 240px, or 60px when collapsed to icons. Sticky, scrolls on its own. */
export function Sidebar() {
  const [collapsed, setCollapsed] = useState(() => readJson(COLLAPSED_KEY, false) === true);
  const toggle = () =>
    setCollapsed((value) => {
      writeJson(COLLAPSED_KEY, !value);
      return !value;
    });
  const ToggleIcon = collapsed ? PanelLeftOpen : PanelLeftClose;
  return (
    <aside
      className={`glass-strong sticky top-0 z-[2] hidden h-dvh shrink-0 flex-col border-y-0 border-l-0 transition-[width] lg:flex ${
        collapsed ? 'w-[60px]' : 'w-[240px]'
      }`}
    >
      <div
        className={`flex h-[48px] shrink-0 items-center border-b border-line ${collapsed ? 'justify-center' : 'px-3'}`}
      >
        <Link
          to="/"
          aria-label="OlivePulse home"
          className="flex items-center rounded-sm p-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <Brand compact={collapsed} />
        </Link>
      </div>
      <nav aria-label="Main" className="flex-1 overflow-y-auto px-2 py-3">
        <SidebarSections collapsed={collapsed} markerId="sidebar-active" />
      </nav>
      <div className={`flex shrink-0 border-t border-glass-line p-2 ${collapsed ? 'justify-center' : 'justify-end'}`}>
        <button
          type="button"
          onClick={toggle}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className={iconButton()}
        >
          <ToggleIcon size={ICON.control} aria-hidden="true" />
        </button>
      </div>
    </aside>
  );
}

/**
 * The same sidebar as a slide-in panel below 1024px, opened by the header's ☰ button. A native modal <dialog>:
 * the focus stays inside, Escape or a click on the dimmed page closes it, and the focus goes back to the ☰ button.
 * Rendered only while open.
 * @param {{ onClose: () => void }} props
 */
export function MobileSidebar({ onClose }) {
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
        <nav aria-label="Main" className="flex-1 overflow-y-auto px-2 py-3">
          <SidebarSections onNavigate={onClose} markerId="sidebar-active-mobile" />
        </nav>
      </div>
    </dialog>
  );
}
