import { Link } from 'react-router';
import { Menu, Search } from 'lucide-react';
import { ICON } from '../ui/iconSizes.js';
import { AccountMenu } from './AccountMenu.jsx';
import { Brand } from './Brand.jsx';
import { SearchButton } from './CommandPalette.jsx';
import { NotificationBell } from './NotificationBell.jsx';
import { ThemeMenu } from './ThemeMenu.jsx';
import { ThemeToggle } from './ThemeToggle.jsx';
import { WorkspaceSwitcher } from './WorkspaceSwitcher.jsx';
import { iconButton } from './shellStyles.js';
import { TopNav } from './TopNav.jsx';
import { useNav } from './useNav.js';

/**
 * The header above every page (Stage 18I, top navigation — there is no sidebar): one sticky glass bar with two rows.
 * Row 1 (56px): the ☰ menu button below 1024px, the logo, the [ Task Operations | Attendance & HR ] switch for people
 * who have it, then search (Ctrl K; an icon on phones), the theme switch, the bell and the account menu.
 * Row 2 (44px, from 1024px): the main menus (TopNav).
 * @param {{ onOpenPalette: () => void, onOpenMenu: () => void, menuOpen: boolean }} props
 */
export function Header({ onOpenPalette, onOpenMenu, menuOpen }) {
  const { notifications, account, activePath, app, all, canSwitchApp } = useNav();
  return (
    <header className="glass-strong sticky top-0 z-40 border-x-0 border-t-0">
      <div className="mx-auto flex h-[56px] w-full max-w-[1600px] items-center gap-2 px-2 sm:px-4 xl:px-6">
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
        <Link
          to="/"
          aria-label="OlivePulse home"
          className={`shrink-0 items-center rounded-lg p-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
            canSwitchApp ? 'hidden sm:flex' : 'flex'
          }`}
        >
          <Brand />
        </Link>
        {canSwitchApp && (
          <>
            <span aria-hidden="true" className="mx-2 hidden h-6 w-px bg-line sm:block" />
            <WorkspaceSwitcher app={app} all={all} />
          </>
        )}
        <div className="ml-auto flex items-center gap-1">
          <div className="mr-1 hidden md:block">
            <SearchButton onOpen={onOpenPalette} />
          </div>
          <button
            type="button"
            onClick={onOpenPalette}
            aria-label="Search pages"
            className={`${iconButton()} md:hidden`}
          >
            <Search size={ICON.nav} aria-hidden="true" />
          </button>
          <ThemeToggle />
          <ThemeMenu />
          {notifications && <NotificationBell active={activePath === notifications.to} />}
          <span aria-hidden="true" className="mx-1 hidden h-6 w-px bg-line sm:block" />
          <AccountMenu items={account} activePath={activePath} />
        </div>
      </div>
      <div className="border-t border-glass-line">
        <div className="mx-auto w-full max-w-[1600px]">
          <TopNav />
        </div>
      </div>
    </header>
  );
}
