import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Activity, Bell, ChevronDown, CornerDownLeft, LogOut, Menu, Moon, Search, Sun, X } from 'lucide-react';
import { visibleNav } from '../../components/layout/navItems.js';
import { Avatar } from '../../components/ui/Avatar.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { useAuth } from '../auth/authContext.js';
import { SearchTrigger, ThemeToggle } from './PreviewParts.jsx';

/*
 * TEMPORARY — Stage 5G step 1 preview. The two navigation options, built on the real menu (navItems.js, so
 * each person sees only their pages). Menu links do not leave the preview: they only mark the item as current.
 */

/** Option B groups: where each page of today's menu goes in the top bar. "My account" is the avatar menu. */
const GROUPS = [
  { label: 'Home', paths: ['/'] },
  { label: 'Work', paths: ['/tasks', '/daily-updates', '/projects'] },
  { label: 'People', paths: ['/employees', '/employees/tree'] },
  { label: 'Reports', paths: ['/reports'] },
  {
    label: 'Admin',
    wide: true,
    paths: [
      '/admin/settings',
      '/admin/work-calendar',
      '/admin/finished-days',
      '/admin/notifications/rules',
      '/admin/email',
      '/admin/permissions',
      '/admin/audit',
      '/admin/sessions',
      '/system/status',
      '/style-guide',
    ],
  },
];

/** The pages this person may open, flat, with their section name. */
function useMenu() {
  const { me, hasPermission } = useAuth();
  return useMemo(() => {
    // The menu in the shape the preview's sidebar used: main pages, Administration, My account.
    const { groups, notifications, account } = visibleNav(me, hasPermission);
    const main = groups.filter((g) => g.label !== 'Admin').flatMap((g) => g.items);
    const admin = groups.find((g) => g.label === 'Admin')?.items ?? [];
    const sections = [
      { label: null, items: notifications ? [...main, notifications] : main },
      { label: 'Administration', items: admin },
      { label: 'My account', items: account },
    ].filter((section) => section.items.length > 0);
    const items = sections.flatMap((section) =>
      section.items.map((item) => ({ ...item, section: section.label ?? 'Main' })),
    );
    return { sections, items };
  }, [me, hasPermission]);
}

function Brand() {
  return (
    <span className="flex items-center gap-2">
      <span className="flex size-8 items-center justify-center rounded-full bg-(--color-fill) text-(--color-on-fill)">
        <Activity size={17} strokeWidth={2.25} aria-hidden="true" />
      </span>
      <span className="font-heading text-[15px] font-semibold tracking-tight text-ink">
        OlivePulse<span className="font-mono font-normal text-primary">_</span>
      </span>
    </span>
  );
}

/** A menu link that stays in the preview. */
function PreviewLink({ item, current, onPick, className, children }) {
  return (
    <a
      href={item.to}
      aria-current={item.to === current ? 'page' : undefined}
      onClick={(event) => {
        event.preventDefault();
        onPick(item.to);
      }}
      className={className}
    >
      {children}
    </a>
  );
}

/** Closes a popover on Escape or a click outside, and gives focus back to its button. */
function usePopover() {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (event) => {
      if (!ref.current?.contains(event.target)) setOpen(false);
    };
    const onKey = (event) => {
      if (event.key === 'Escape') {
        setOpen(false);
        ref.current?.querySelector('button')?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  return { open, setOpen, ref };
}

const pillLink = (active) =>
  `flex h-9 items-center gap-1.5 rounded-full px-3.5 font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary ${
    active ? 'bg-primary-soft text-primary' : 'text-ink-muted hover:bg-surface-alt hover:text-ink'
  }`;

const menuLink = (active) =>
  `flex h-9 items-center gap-2.5 rounded-full px-3 transition-colors max-lg:h-touch focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary ${
    active ? 'bg-primary-soft font-medium text-primary' : 'text-ink hover:bg-surface-alt'
  }`;

function MenuItems({ items, current, onPick, onDone, columns = 1 }) {
  return (
    <ul className={columns === 2 ? 'grid grid-cols-2 gap-0.5' : 'flex flex-col gap-0.5'}>
      {items.map((item) => {
        const Icon = item.icon;
        const active = item.to === current;
        return (
          <li key={item.to}>
            <PreviewLink
              item={item}
              current={current}
              onPick={(to) => {
                onPick(to);
                onDone?.();
              }}
              className={menuLink(active)}
            >
              <Icon size={16} aria-hidden="true" className={active ? 'text-primary' : 'text-ink-muted'} />
              {item.label}
            </PreviewLink>
          </li>
        );
      })}
    </ul>
  );
}

/** A group of the top bar: a single link, or a button that opens a dropdown of links. */
function NavGroup({ group, items, current, onPick }) {
  const { open, setOpen, ref } = usePopover();
  const id = useId();
  const active = items.some((item) => item.to === current);
  if (items.length === 1) {
    return (
      <li>
        <PreviewLink item={items[0]} current={current} onPick={onPick} className={pillLink(active)}>
          {group.label}
        </PreviewLink>
      </li>
    );
  }
  return (
    <li ref={ref} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((value) => !value)}
        className={pillLink(active || open)}
      >
        {group.label}
        <ChevronDown
          size={14}
          aria-hidden="true"
          className={`transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
        />
      </button>
      {open && (
        <div
          id={id}
          className={`absolute top-full z-50 mt-3 rounded-2xl border border-line bg-(--color-raised) p-1.5 ${
            group.wide ? 'right-0 w-[30rem]' : 'left-0 w-60'
          }`}
        >
          <p className="px-3 pt-1.5 pb-2 font-mono text-overline tracking-wider text-ink-muted uppercase">
            {group.label}
          </p>
          <MenuItems
            items={items}
            current={current}
            onPick={onPick}
            onDone={() => setOpen(false)}
            columns={group.wide ? 2 : 1}
          />
        </div>
      )}
    </li>
  );
}

/** Avatar button with the "My account" pages and Sign out. */
function AccountMenu({ items, current, onPick }) {
  const { me } = useAuth();
  const { open, setOpen, ref } = usePopover();
  const id = useId();
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        aria-label={`Account: ${me.employee.displayName}`}
        onClick={() => setOpen((value) => !value)}
        className="flex size-control items-center justify-center rounded-full transition-colors hover:bg-surface-alt focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary max-sm:size-touch"
      >
        <Avatar name={me.employee.displayName} size="md" />
      </button>
      {open && (
        <div
          id={id}
          className="absolute top-full right-0 z-50 mt-3 w-64 rounded-2xl border border-line bg-(--color-raised) p-1.5"
        >
          <div className="border-b border-line px-3 pt-1.5 pb-3">
            <p className="font-medium text-ink">{me.employee.displayName}</p>
            <p className="font-mono text-caption text-ink-muted">
              {me.role.name} · {me.employee.employeeCode}
            </p>
          </div>
          <div className="pt-1.5">
            <MenuItems items={items} current={current} onPick={onPick} onDone={() => setOpen(false)} />
          </div>
          <div className="mt-1.5 border-t border-line pt-1.5">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className={`${menuLink(false)} w-full`}
              title="Not active in the preview"
            >
              <LogOut size={16} aria-hidden="true" className="text-ink-muted" />
              Sign out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function BellLink() {
  return (
    <a
      href="/notifications"
      onClick={(event) => event.preventDefault()}
      aria-label="Notifications, 3 unread (sample count)"
      className="relative flex size-control items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-surface-alt hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary max-sm:size-touch"
    >
      <Bell size={18} aria-hidden="true" />
      <span
        aria-hidden="true"
        className="absolute top-0.5 right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-(--color-fill) px-1 font-mono text-[10px] font-semibold text-(--color-on-fill)"
      >
        3
      </span>
    </a>
  );
}

/** Full-screen menu on phones (both options), grouped like the desktop menu. */
function MobileSheet({ open, onClose, groups, current, onPick, buttonRef }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape') {
        onClose();
        buttonRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, buttonRef]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 lg:hidden">
      <button type="button" aria-label="Close menu" className="absolute inset-0 bg-side/50" onClick={onClose} />
      <div
        id="p5g-mobile-nav"
        className="absolute inset-x-2 top-2 bottom-2 flex flex-col overflow-hidden rounded-2xl border border-line bg-surface"
      >
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-line px-4">
          <Brand />
          <Button variant="ghost" iconOnly icon={X} label="Close menu" onClick={onClose} />
        </div>
        <nav aria-label="Main" className="flex flex-col gap-5 overflow-y-auto p-3">
          {groups.map((group) => (
            <div key={group.label}>
              <p className="mb-1.5 px-3 font-mono text-overline tracking-wider text-ink-muted uppercase">
                {group.label}
              </p>
              <MenuItems items={group.items} current={current} onPick={onPick} onDone={onClose} />
            </div>
          ))}
        </nav>
      </div>
    </div>
  );
}

/**
 * Option B: a floating pill bar at the top with grouped menus (Home · Work · People · Reports · Admin), search with
 * Ctrl K, the theme switch, notifications and the avatar menu. Below 1024px the groups move into a full-screen menu.
 */
export function TopBarShell({ theme, onToggleTheme, onOpenPalette, current, onPick, children }) {
  const { items, sections } = useMenu();
  const [sheetOpen, setSheetOpen] = useState(false);
  const menuButton = useRef(null);
  const byPath = (path) => items.filter((item) => item.to === path);
  const groups = GROUPS.map((group) => ({ ...group, items: group.paths.flatMap(byPath) })).filter(
    (group) => group.items.length > 0,
  );
  const account = sections.find((section) => section.label === 'My account')?.items ?? [];
  const sheetGroups = [...groups, { label: 'My account', items: account }];

  return (
    <div className="p5g-grid min-h-screen">
      <a
        href="#p5g-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[60] focus:rounded-full focus:bg-surface focus:px-4 focus:py-2"
      >
        Skip to content
      </a>
      <header className="sticky top-0 z-40 px-2 pt-2 sm:px-3 sm:pt-3">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-2 rounded-full border border-line bg-(--color-raised)/90 pr-2 pl-4 backdrop-blur-md">
          <Brand />
          <nav aria-label="Main" className="mx-auto hidden lg:block">
            <ul className="flex items-center gap-0.5">
              {groups.map((group) => (
                <NavGroup key={group.label} group={group} items={group.items} current={current} onPick={onPick} />
              ))}
            </ul>
          </nav>
          <div className="ml-auto flex items-center gap-1 lg:ml-0">
            <SearchTrigger onOpen={onOpenPalette} />
            <ThemeToggle theme={theme} onToggle={onToggleTheme} />
            <BellLink />
            <span className="max-lg:hidden">
              <AccountMenu items={account} current={current} onPick={onPick} />
            </span>
            <span className="lg:hidden">
              <Button
                ref={menuButton}
                variant="ghost"
                iconOnly
                icon={Menu}
                label="Open menu"
                aria-expanded={sheetOpen}
                aria-controls="p5g-mobile-nav"
                onClick={() => setSheetOpen(true)}
              />
            </span>
          </div>
        </div>
      </header>
      <MobileSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        groups={sheetGroups}
        current={current}
        onPick={onPick}
        buttonRef={menuButton}
      />
      <main
        id="p5g-main"
        tabIndex={-1}
        className="mx-auto w-full max-w-6xl px-3 pt-6 pb-28 outline-none sm:px-4 sm:pt-8"
      >
        {children}
      </main>
    </div>
  );
}

/**
 * Option A: a sidebar panel in the reference style (rounded, thin border, amber pill for the current page) with
 * today's sections, and a slim top bar with search, the theme switch, notifications and the person.
 * Below 1024px the sidebar becomes the same full-screen menu.
 */
export function SidebarShell({ theme, onToggleTheme, onOpenPalette, current, onPick, children }) {
  const { me } = useAuth();
  const { sections } = useMenu();
  const [sheetOpen, setSheetOpen] = useState(false);
  const menuButton = useRef(null);
  const groups = sections.map((section) => ({ label: section.label ?? 'Main', items: section.items }));
  const currentLabel = sections.flatMap((section) => section.items).find((item) => item.to === current)?.label;

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[16rem_1fr] lg:gap-3 lg:p-3">
      <a
        href="#p5g-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[60] focus:rounded-full focus:bg-surface focus:px-4 focus:py-2"
      >
        Skip to content
      </a>
      <aside className="sticky top-3 hidden h-[calc(100vh-1.5rem)] flex-col overflow-hidden rounded-2xl border border-line bg-surface lg:flex">
        <div className="flex h-16 shrink-0 items-center border-b border-line px-4">
          <Brand />
        </div>
        <nav aria-label="Main" className="flex flex-1 flex-col gap-5 overflow-y-auto p-3">
          {groups.map((group) => (
            <div key={group.label}>
              {group.label !== 'Main' && (
                <p className="mb-1.5 px-3 font-mono text-overline tracking-wider text-ink-muted uppercase">
                  {group.label}
                </p>
              )}
              <MenuItems items={group.items} current={current} onPick={onPick} />
            </div>
          ))}
        </nav>
        <div className="flex items-center gap-2.5 border-t border-line p-3">
          <Avatar name={me.employee.displayName} size="md" />
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate font-medium text-ink">{me.employee.displayName}</p>
            <p className="truncate font-mono text-caption text-ink-muted">{me.role.name}</p>
          </div>
          <Button variant="ghost" iconOnly icon={LogOut} label="Sign out (not active in the preview)" />
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b border-line bg-app/90 px-3 backdrop-blur-md sm:px-4 lg:top-3 lg:h-14 lg:rounded-full lg:border lg:bg-(--color-raised)/90 lg:pr-2 lg:pl-5">
          <span className="lg:hidden">
            <Button
              ref={menuButton}
              variant="ghost"
              iconOnly
              icon={Menu}
              label="Open menu"
              aria-expanded={sheetOpen}
              aria-controls="p5g-mobile-nav"
              onClick={() => setSheetOpen(true)}
            />
          </span>
          <span className="lg:hidden">
            <Brand />
          </span>
          <p className="hidden font-mono text-small text-ink-muted lg:block">
            <span aria-hidden="true">~/</span>
            {currentLabel?.toLowerCase().replaceAll(' ', '-') ?? 'home'}
          </p>
          <div className="ml-auto flex items-center gap-1">
            <SearchTrigger onOpen={onOpenPalette} wide />
            <ThemeToggle theme={theme} onToggle={onToggleTheme} />
            <BellLink />
          </div>
        </header>
        <MobileSheet
          open={sheetOpen}
          onClose={() => setSheetOpen(false)}
          groups={groups}
          current={current}
          onPick={onPick}
          buttonRef={menuButton}
        />
        <main
          id="p5g-main"
          tabIndex={-1}
          className="p5g-grid w-full flex-1 px-3 pt-6 pb-28 outline-none sm:px-4 lg:mt-3 lg:rounded-2xl lg:px-6"
        >
          <div className="mx-auto max-w-6xl">{children}</div>
        </main>
      </div>
    </div>
  );
}

/**
 * Ctrl K command palette: a searchable list of the pages this person may open, plus a theme action.
 * A combobox with a listbox (arrow keys, Enter, Escape), in a native <dialog> so focus stays inside.
 */
export function CommandPalette({ onClose, onPick, theme, onToggleTheme }) {
  const { items } = useMenu();
  const ref = useRef(null);
  const listId = useId();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);

  useEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement;
    dialog.showModal();
    return () => {
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, []);

  const actions = [
    {
      to: '#theme',
      label: `Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`,
      section: 'Action',
      icon: theme === 'dark' ? Sun : Moon,
    },
  ];
  const words = query.trim().toLowerCase();
  const results = [...items, ...actions].filter(
    (item) => !words || `${item.label} ${item.section}`.toLowerCase().includes(words),
  );
  const index = Math.min(active, Math.max(0, results.length - 1));

  const choose = (item) => {
    if (!item) return;
    if (item.to === '#theme') onToggleTheme();
    else onPick(item.to);
    onClose();
  };

  const onKeyDown = (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((index + 1) % Math.max(1, results.length));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((index - 1 + results.length) % Math.max(1, results.length));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      choose(results[index]);
    }
  };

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
      className="mx-auto mt-[12vh] w-[calc(100%-1.5rem)] max-w-lg overflow-hidden rounded-2xl border border-line bg-(--color-raised) p-0 text-ink backdrop:bg-side/55"
    >
      <div className="flex items-center gap-2.5 border-b border-line px-4">
        <Search size={17} className="shrink-0 text-ink-muted" aria-hidden="true" />
        {/* The input keeps focus; the highlight moves with aria-activedescendant (combobox pattern). */}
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
          className="h-14 min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-ink-muted"
        />
        <kbd className="rounded-full border border-line bg-surface-alt px-1.5 py-0.5 font-mono text-[11px] text-ink-muted">
          Esc
        </kbd>
      </div>
      <ul id={listId} role="listbox" aria-label="Pages" className="max-h-[50vh] overflow-y-auto p-1.5">
        {results.length === 0 && <li className="px-3 py-6 text-center text-ink-muted">No page matches “{query}”.</li>}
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
              className={`flex h-10 cursor-pointer items-center gap-3 rounded-full px-3 ${
                selected ? 'bg-primary-soft text-primary' : 'text-ink'
              }`}
            >
              <Icon size={16} aria-hidden="true" className={selected ? 'text-primary' : 'text-ink-muted'} />
              <span className="flex-1 truncate">{item.label}</span>
              <span className="font-mono text-[11px] text-ink-muted">{item.section}</span>
              {selected && <CornerDownLeft size={14} aria-hidden="true" />}
            </li>
          );
        })}
      </ul>
      <p className="flex gap-4 border-t border-line px-4 py-2.5 font-mono text-[11px] text-ink-muted">
        <span>↑↓ move</span>
        <span>Enter open</span>
        <span>Esc close</span>
      </p>
    </dialog>
  );
}
