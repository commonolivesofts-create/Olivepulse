import { Link } from 'react-router';
import { ChevronDown, Menu } from 'lucide-react';
import { ICON } from '../ui/iconSizes.js';
import { AccountMenu } from './AccountMenu.jsx';
import { AppSwitch } from './AppSwitch.jsx';
import { Brand } from './Brand.jsx';
import { SearchButton } from './CommandPalette.jsx';
import { MenuLink, NavMenu } from './NavMenu.jsx';
import { NotificationBell } from './NotificationBell.jsx';
import { ThemeToggle } from './ThemeToggle.jsx';
import { iconButton, pill } from './shellStyles.js';
import { useNav } from './useNav.js';

/** A group of the bar: a plain link when the person can see only one of its pages, otherwise a dropdown. */
function NavGroup({ group, activePath }) {
  const active = group.items.some((item) => item.to === activePath);
  if (group.items.length === 1) {
    const [item] = group.items;
    return (
      <li>
        <Link to={item.to} aria-current={active ? 'page' : undefined} className={pill(active)}>
          {item.label}
        </Link>
      </li>
    );
  }
  return (
    <li>
      <NavMenu
        align={group.wide ? 'right' : 'left'}
        panelClassName={group.wide ? 'w-[30rem]' : 'w-60'}
        buttonClassName={(open) => pill(active, open)}
        label={
          <>
            {group.label}
            <ChevronDown aria-hidden="true" className="size-3.5" />
          </>
        }
      >
        {(close) => (
          <>
            <p className="px-3 pt-1.5 pb-2 font-mono text-overline tracking-wider text-ink-muted uppercase">
              {group.label}
            </p>
            <ul className={group.wide ? 'grid grid-cols-2 gap-0.5' : 'flex flex-col gap-0.5'}>
              {group.items.map((item) => (
                <li key={item.to}>
                  <MenuLink item={item} active={item.to === activePath} onNavigate={close} />
                </li>
              ))}
            </ul>
          </>
        )}
      </NavMenu>
    </li>
  );
}

/**
 * The floating pill top bar (Stage 5G part 2, Amendment 7.2-B option B).
 * From 1024px: logo · Tasks | HRMS switch (Admins with both apps) · the menu groups of that app · search (Ctrl K), theme switch, bell, avatar menu.
 * Below: logo, bell and a menu button that opens the full-screen menu.
 * @param {{ onOpenPalette: () => void, onOpenMenu: () => void, menuOpen: boolean }} props
 */
export function TopBar({ onOpenPalette, onOpenMenu, menuOpen }) {
  const { groups, notifications, account, activePath, all, app, canSwitchApp } = useNav();
  return (
    <header className="sticky top-0 z-40 px-2 pt-2 sm:px-6 sm:pt-3 lg:px-8 2xl:px-12">
      <div className="op-float flex h-14 w-full items-center gap-2 rounded-full border border-line bg-raised/85 pr-2 pl-2 backdrop-blur-xl backdrop-saturate-150 sm:pl-3">
        <Link
          to="/"
          aria-label="OlivePulse home"
          className="flex shrink-0 items-center rounded-full p-1 max-sm:min-h-touch focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <Brand />
        </Link>
        {canSwitchApp && (
          <div className="hidden sm:block">
            <AppSwitch app={app} all={all} />
          </div>
        )}

        <nav aria-label="Main" className="mx-auto hidden lg:block">
          <ul className="flex items-center gap-0.5">
            {groups.map((group) => (
              <NavGroup key={group.label} group={group} activePath={activePath} />
            ))}
          </ul>
        </nav>

        <div className="ml-auto flex items-center gap-1 lg:ml-0">
          <div className="hidden items-center gap-1 lg:flex">
            <SearchButton onOpen={onOpenPalette} />
            <ThemeToggle />
          </div>
          {notifications && <NotificationBell active={activePath === notifications.to} />}
          <div className="hidden lg:block">
            <AccountMenu items={account} activePath={activePath} />
          </div>
          <button
            type="button"
            onClick={onOpenMenu}
            aria-label="Open menu"
            aria-expanded={menuOpen}
            aria-haspopup="dialog"
            className={`${iconButton()} lg:hidden`}
          >
            <Menu size={ICON.feature} aria-hidden="true" />
          </button>
        </div>
      </div>
    </header>
  );
}
