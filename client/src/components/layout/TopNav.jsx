import { useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { AnimatePresence, motion } from 'framer-motion';
import { Icon } from '../ui/Icon.jsx';
import { MENU_ICONS } from './menuIcons.js';
import { useNav } from './useNav.js';

/**
 * Stage 20 (mockup v2): underlined tabs — icon and label, the current menu in ink with its icon in the accent and a
 * 2px accent line under it that slides between tabs (spring 400 / 30). Dropdown panels unchanged in behaviour.
 *
 * The main navigation (Stage 19, back by the product owner's choice on 1 Dec 2026, replacing the sidebar): one row of
 * short menus with icons in the header's second row — Home, My space,
 * Work, People, Attendance, Leave, Payroll, Reports, Admin — only those with pages this person may open, and in a
 * workspace only that workspace's pages. A menu with one page is a plain link; a menu with more is a button that
 * opens a panel with a column per section (icon, name). The menu holding the current page sits on a white pill with
 * a soft shadow, in the accent colour; the pill slides between menus (spring 400 / 30).
 *
 * A disclosure menu (the pattern for site navigation): Enter / Space or ↓ opens, Escape closes and gives the focus
 * back, a click outside or choosing a page closes it. Shown from 1024px; smaller screens use the ☰ menu.
 */
export function TopNav() {
  const { menus, menuKey, activePath } = useNav();
  const [open, setOpen] = useState(null);
  const { pathname } = useLocation();
  const navRef = useRef(null);

  // A page change closes the open panel (adjusting state during render, instead of an effect).
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setOpen(null);
  }

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (event) => {
      if (!navRef.current?.contains(event.target)) setOpen(null);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  return (
    <nav ref={navRef} aria-label="Main" className="hidden items-end lg:flex">
      <ul className="flex items-end gap-0.5">
        {menus.map((menu, index) => (
          <li key={menu.key} className="relative flex items-stretch">
            {menu.items.length === 1 ? (
              <MenuLink
                item={menu.items[0]}
                label={menu.label}
                current={menu.key === menuKey}
                active={activePath}
                menuKey={menu.key}
              />
            ) : (
              <MenuButton
                menu={menu}
                current={menu.key === menuKey}
                activePath={activePath}
                open={open === menu.key}
                onToggle={() => setOpen(open === menu.key ? null : menu.key)}
                onClose={() => setOpen(null)}
                alignRight={index > menus.length / 2}
              />
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}

const ITEM =
  'relative flex items-center gap-2 rounded-t-[10px] px-3 pt-2.5 pb-3 text-[13.5px] leading-none font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary';

/** The 2px accent line under the current tab; it slides between tabs. */
function Underline() {
  return (
    <motion.span
      layoutId="topnav-current"
      transition={{ type: 'spring', stiffness: 400, damping: 30 }}
      aria-hidden="true"
      className="absolute inset-x-0 -bottom-px h-[2px] rounded-full bg-fill"
    />
  );
}

/** The menu's icon (accent on the current tab). */
function MenuIcon({ menuKey, current }) {
  const name = MENU_ICONS[menuKey];
  return name ? <Icon name={name} size={19} fill={current} className={current ? 'text-primary' : ''} /> : null;
}

function MenuLink({ item, label, current, active, menuKey }) {
  return (
    <Link
      to={item.to}
      aria-current={item.to === active ? 'page' : undefined}
      className={`${ITEM} ${current ? 'text-ink' : 'text-ink-muted hover:text-ink'}`}
    >
      <MenuIcon menuKey={menuKey} current={current} />
      {label}
      {current && <Underline />}
    </Link>
  );
}

function MenuButton({ menu, current, activePath, open, onToggle, onClose, alignRight }) {
  const panelId = useId();
  const buttonRef = useRef(null);
  const panelRef = useRef(null);
  const columns = menu.sections.length;

  const focusLinks = (where) => {
    const links = [...(panelRef.current?.querySelectorAll('a') ?? [])];
    if (where === 'first') links[0]?.focus();
    if (where === 'last') links.at(-1)?.focus();
    return links;
  };

  const onPanelKey = (event) => {
    const links = focusLinks();
    const i = links.indexOf(document.activeElement);
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      buttonRef.current?.focus();
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      links[Math.min(links.length - 1, i + 1)]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      links[Math.max(0, i - 1)]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      links[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      links.at(-1)?.focus();
    }
  };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={onToggle}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            if (!open) onToggle();
            requestAnimationFrame(() => focusLinks('first'));
          } else if (event.key === 'Escape' && open) {
            onClose();
          }
        }}
        className={`${ITEM} ${current || open ? 'text-ink' : 'text-ink-muted hover:text-ink'} ${
          open ? 'bg-surface-alt' : ''
        }`}
      >
        <MenuIcon menuKey={menu.key} current={current} />
        {menu.label}
        <Icon
          name="expand_more"
          size={16}
          className={`transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
        />
        {current && <Underline />}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            ref={panelRef}
            id={panelId}
            onKeyDown={onPanelKey}
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.16 }}
            className={`op-float absolute top-full z-50 mt-2 origin-top rounded-[20px] border border-line bg-raised p-2 shadow-[0_24px_48px_-12px_var(--color-glass-shadow),0_8px_20px_var(--color-glass-shadow)] ${
              alignRight ? 'right-0' : 'left-0'
            }`}
            style={{ width: columns > 1 ? 'min(560px, 90vw)' : '280px' }}
          >
            <div className={`grid gap-1 ${columns > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
              {menu.sections.map((section) => (
                <div key={section.key} className="min-w-0">
                  {columns > 1 && (
                    <p className="px-2.5 pt-1.5 pb-1 text-overline font-semibold tracking-wider text-ink-muted uppercase">
                      {section.label}
                    </p>
                  )}
                  <ul className="flex flex-col gap-0.5">
                    {section.items.map((item) => (
                      <li key={item.to}>
                        <PanelLink item={item} active={item.to === activePath} onNavigate={onClose} />
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

function PanelLink({ item, active, onNavigate }) {
  const Icon = item.icon;
  return (
    <Link
      to={item.to}
      aria-current={active ? 'page' : undefined}
      onClick={onNavigate}
      className={`group flex min-h-[38px] items-center gap-2.5 rounded-xl px-2 py-1.5 text-small transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary ${
        active ? 'bg-primary-soft font-semibold text-primary' : 'font-medium text-ink hover:bg-surface-alt'
      }`}
    >
      <span
        className={`flex size-[28px] shrink-0 items-center justify-center rounded-lg transition-colors ${
          active ? 'bg-fill text-on-fill' : 'bg-surface-alt text-ink-muted group-hover:text-primary'
        }`}
      >
        <Icon className="size-3.5" aria-hidden="true" />
      </span>
      <span className="min-w-0 truncate">{item.label}</span>
    </Link>
  );
}
