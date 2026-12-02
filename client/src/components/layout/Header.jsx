import { Link } from 'react-router';
import { Menu, Search } from 'lucide-react';
import { ICON } from '../ui/iconSizes.js';
import { AccountMenu } from './AccountMenu.jsx';
import { Brand } from './Brand.jsx';
import { HeaderEntitySwitch } from './HeaderEntitySwitch.jsx';
import { useAuth } from '../../features/auth/authContext.js';
import { SearchButton } from './CommandPalette.jsx';
import { NotificationBell } from './NotificationBell.jsx';
import { ThemeMenu } from './ThemeMenu.jsx';
import { TopNav } from './TopNav.jsx';
import { WorkspaceSwitcher } from './WorkspaceSwitcher.jsx';
import { iconButton } from './shellStyles.js';
import { useNav } from './useNav.js';

/**
 * The header above every page (Stage 19, top navigation): one sticky frosted bar across the full width with a soft
 * shadow, two rows. Row 1: the ☰ menu button below 1024px, the logo, the [ Task Operations | Attendance & HR ] switch
 * for people who have it, then search (Ctrl K; an icon on phones), the colour theme, the bell and the account menu
 * with the person's name and role; in Attendance & HR the global entity switch sits after the workspace switch.
 * Row 2 (from 1024px): the main menus (TopNav). Below 1024px the menus open as a
 * slide-in panel from ☰.
 * @param {{ onOpenPalette: () => void, onOpenMenu: () => void, menuOpen: boolean }} props
 */
export function Header({ onOpenPalette, onOpenMenu, menuOpen }) {
  const { notifications, account, activePath, app, all, canSwitchApp } = useNav();
  const { hasPermission } = useAuth();
  // Attendance & HR: the global entity switch (2026-12-02). People without the workspace switch see it on HR access.
  const hrWorkspace = hasPermission('hrms.view') && (!canSwitchApp || app === 'hrms');
  return (
    <header className="glass-strong sticky top-0 z-40 rounded-b-2xl shadow-[0_10px_30px_var(--color-glass-shadow),0_1px_3px_var(--color-glass-shadow)] lg:top-3 lg:rounded-2xl">
      <div className="flex h-[58px] items-center gap-2 px-2 sm:px-4">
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
          aria-label="Home"
          className={`shrink-0 items-center rounded-lg p-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
            canSwitchApp ? 'hidden sm:flex' : 'flex'
          }`}
        >
          <span className="lg:hidden">
            <Brand compact />
          </span>
          <span className="hidden lg:block">
            <Brand tagline />
          </span>
        </Link>
        {canSwitchApp && (
          <>
            <span aria-hidden="true" className="mx-1 hidden h-7 w-px bg-line sm:block" />
            <WorkspaceSwitcher app={app} all={all} />
          </>
        )}
        {hrWorkspace && <HeaderEntitySwitch />}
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
          <ThemeMenu />
          {notifications && <NotificationBell active={activePath === notifications.to} />}
          <span aria-hidden="true" className="mx-1 hidden h-6 w-px bg-line sm:block" />
          <AccountMenu items={account} activePath={activePath} />
        </div>
      </div>
      <div className="hidden border-t border-line/60 lg:block">
        <TopNav />
      </div>
    </header>
  );
}
