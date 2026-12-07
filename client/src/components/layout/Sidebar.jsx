import { useId, useState } from 'react';
import { Link } from 'react-router';
import { motion } from 'framer-motion';
import { ChevronDown, PanelLeftClose, PanelLeftOpen, X } from '../ui/symbols.jsx';
import { Icon as Symbol } from '../ui/Icon.jsx';
import { ICON } from '../ui/iconSizes.js';
import { Brand } from './Brand.jsx';
import { MENU_ICONS } from './menuIcons.js';
import { useNav } from './useNav.js';

const OPEN_KEY = 'olivepulse.sidebar.open';
const readOpen = () => {
  try {
    return new Set(JSON.parse(window.localStorage.getItem(OPEN_KEY) ?? '[]'));
  } catch {
    return new Set();
  }
};
const writeOpen = (set) => {
  try {
    window.localStorage.setItem(OPEN_KEY, JSON.stringify([...set]));
  } catch {
    // storage blocked: remembered for this visit only
  }
};

const row =
  'relative flex h-[38px] w-full items-center gap-3 rounded-xl text-small transition-colors max-lg:h-touch ' +
  'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary';

/**
 * The pastel sidebar (Stage 19, replaces the Stage 18I top navigation): the logo and app name, the short menus of
 * sidebar.js (Home, My space, Work, People, Attendance, Leave, Payroll, Reports, Admin) with Lucide outline icons,
 * and soft layered artwork at the bottom. A menu with one page is a link; a menu with more folds open to show its
 * pages (grouped by section when it has several). The current page sits on a white translucent pill. The menu of
 * the current page is always open; other open menus are remembered in this browser.
 *
 * `collapsed` (wide screens only) shows the icons alone; choosing a menu with several pages then expands the sidebar.
 * @param {{ collapsed?: boolean, onToggleCollapse?: () => void, onExpand?: () => void, onClose?: () => void,
 *           onNavigate?: () => void }} props  `onClose` shows a close button instead (the phone menu)
 */
export function Sidebar({ collapsed = false, onToggleCollapse, onExpand, onClose, onNavigate }) {
  const { menus, menuKey, activePath } = useNav();
  const [open, setOpen] = useState(readOpen);
  const baseId = useId();
  const markerId = `${baseId}-active`;

  const toggle = (key) =>
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      writeOpen(next);
      return next;
    });

  return (
    <div className="side-surface flex h-full flex-col overflow-hidden rounded-3xl">
      <div className={`flex shrink-0 items-center gap-2 pt-4 pb-3 ${collapsed ? 'flex-col px-2' : 'pr-2 pl-4'}`}>
        <Link
          to="/"
          onClick={onNavigate}
          // No aria-label: the spoken name is the visible logo text plus "home" (WCAG 2.5.3).
          className="min-w-0 flex-1 rounded-xl p-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <Brand compact={collapsed} tagline />
          <span className="sr-only">, home</span>
        </Link>
        {onClose ? (
          <button type="button" onClick={onClose} aria-label="Close menu" className={sideButton}>
            <X size={ICON.feature} aria-hidden="true" />
          </button>
        ) : (
          onToggleCollapse && (
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label={collapsed ? 'Expand menu' : 'Collapse menu'}
              aria-expanded={!collapsed}
              title={collapsed ? 'Expand menu' : 'Collapse menu'}
              className={sideButton}
            >
              {collapsed ? (
                <PanelLeftOpen size={ICON.nav} aria-hidden="true" />
              ) : (
                <PanelLeftClose size={ICON.nav} aria-hidden="true" />
              )}
            </button>
          )
        )}
      </div>

      <nav
        aria-label="Main"
        className={`relative z-[1] min-h-0 flex-1 overflow-y-auto pb-3 ${collapsed ? 'px-2' : 'px-3'}`}
      >
        <ul className="flex flex-col gap-0.5">
          {menus.map((menu) => {
            const iconName = MENU_ICONS[menu.key] ?? 'space_dashboard';
            const isActive = menu.key === menuKey;
            const single = menu.items.length === 1;
            if (single) {
              const item = menu.items[0];
              return (
                <li key={menu.key}>
                  <Link
                    to={item.to}
                    onClick={onNavigate}
                    aria-current={item.to === activePath ? 'page' : undefined}
                    aria-label={collapsed ? menu.label : undefined}
                    title={collapsed ? menu.label : undefined}
                    className={`${row} ${collapsed ? 'justify-center' : 'px-3'} ${
                      isActive ? 'font-semibold text-ink' : 'font-medium text-ink hover:bg-surface/45'
                    }`}
                  >
                    {isActive && <ActivePill id={markerId} />}
                    <Symbol
                      name={iconName}
                      size={20}
                      fill={isActive}
                      className={`relative ${isActive ? 'text-primary' : ''}`}
                    />
                    {!collapsed && <span className="relative truncate">{menu.label}</span>}
                  </Link>
                </li>
              );
            }
            const expanded = !collapsed && (open.has(menu.key) || isActive);
            const listId = `${baseId}-${menu.key}`;
            return (
              <li key={menu.key}>
                <button
                  type="button"
                  aria-expanded={collapsed ? undefined : expanded}
                  aria-controls={collapsed ? undefined : listId}
                  aria-label={collapsed ? menu.label : undefined}
                  title={collapsed ? menu.label : undefined}
                  onClick={() => {
                    if (collapsed) {
                      if (!open.has(menu.key)) toggle(menu.key);
                      onExpand?.();
                    } else if (!isActive) toggle(menu.key);
                  }}
                  className={`${row} ${collapsed ? 'justify-center' : 'px-3'} ${
                    isActive && collapsed ? 'font-semibold text-ink' : 'font-medium text-ink hover:bg-surface/45'
                  }`}
                >
                  {isActive && collapsed && <ActivePill id={markerId} />}
                  <Symbol
                    name={iconName}
                    size={20}
                    fill={isActive}
                    className={`relative ${isActive ? 'text-primary' : ''}`}
                  />
                  {!collapsed && (
                    <>
                      <span className={`relative flex-1 truncate text-left ${isActive ? 'font-semibold' : ''}`}>
                        {menu.label}
                      </span>
                      <ChevronDown
                        size={ICON.inline}
                        aria-hidden="true"
                        className={`relative text-ink-muted transition-transform ${expanded ? '' : '-rotate-90'}`}
                      />
                    </>
                  )}
                </button>
                {expanded && (
                  <div id={listId} className="mt-0.5 mb-1 ml-[22px] border-l border-ink/10 pl-2">
                    {menu.sections.map((section) => (
                      <div key={section.key}>
                        {menu.sections.length > 1 && (
                          <p className="px-2.5 pt-2 pb-1 text-overline font-semibold tracking-wider text-ink-muted uppercase">
                            {section.label}
                          </p>
                        )}
                        <ul className="flex flex-col gap-px">
                          {section.items.map((item) => {
                            const current = item.to === activePath;
                            return (
                              <li key={item.to}>
                                <Link
                                  to={item.to}
                                  onClick={onNavigate}
                                  aria-current={current ? 'page' : undefined}
                                  className={`relative flex h-[32px] items-center rounded-lg px-2.5 text-small transition-colors max-lg:h-touch focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary ${
                                    current ? 'font-semibold text-ink' : 'text-ink hover:bg-surface/45'
                                  }`}
                                >
                                  {current && <ActivePill id={markerId} />}
                                  <span className="relative truncate">{item.label}</span>
                                </Link>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </nav>

      {!collapsed && <SidebarArt />}
    </div>
  );
}

const sideButton =
  'flex size-control shrink-0 items-center justify-center rounded-lg text-ink transition-colors hover:bg-surface/55 ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary max-lg:size-touch';

/** The white translucent pill behind the current page; it slides between items (spring 400 / 30). */
function ActivePill({ id }) {
  return (
    <motion.span
      layoutId={id}
      transition={{ type: 'spring', stiffness: 400, damping: 30 }}
      aria-hidden="true"
      className="absolute inset-0 rounded-[inherit] bg-surface/80 shadow-[0_4px_14px_var(--color-glass-shadow)]"
    />
  );
}

/**
 * Abstract layered artwork at the foot of the sidebar (decorative): translucent white and pastel waves in the
 * theme's colours. Hidden when the window is short, so it never pushes the menu.
 */
function SidebarArt() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none relative -mt-10 h-[150px] shrink-0 [@media(max-height:760px)]:hidden"
    >
      <svg viewBox="0 0 240 150" preserveAspectRatio="none" className="absolute inset-0 size-full">
        <path
          d="M-10 150 C 10 90, 70 55, 160 48 C 120 80, 95 115, 85 150 Z"
          fill="var(--color-surface)"
          fillOpacity="0.55"
        />
        <path d="M55 150 C 80 95, 140 62, 250 56 L 250 150 Z" fill="var(--color-pastel-3)" fillOpacity="0.75" />
        <path d="M120 150 C 125 112, 170 88, 250 90 L 250 150 Z" fill="var(--color-pastel-2)" fillOpacity="0.85" />
        <path
          d="M-10 150 C 35 118, 95 108, 160 128 C 125 138, 95 145, 75 150 Z"
          fill="var(--color-pastel-1)"
          fillOpacity="0.8"
        />
        <path
          d="M25 148 C 55 100, 105 68, 180 58"
          stroke="var(--color-surface)"
          strokeOpacity="0.8"
          strokeWidth="1.2"
          fill="none"
        />
        <path
          d="M150 150 C 160 120, 195 102, 245 96"
          stroke="var(--color-surface)"
          strokeOpacity="0.65"
          strokeWidth="1"
          fill="none"
        />
      </svg>
    </div>
  );
}
