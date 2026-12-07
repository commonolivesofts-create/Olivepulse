import { Link } from 'react-router';
import { Icon } from '../ui/Icon.jsx';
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
 * The header above every page (Stage 20, mockup v2): a sticky frosted bar across the full width with a hairline
 * under it; its content is centred at most 1560px wide, like the page.
 * Row 1: ☰ (below 1024px), the logo, the sliding workspace switch in the middle (people with both workspaces), then
 * search (Ctrl K; an icon on phones), sun/moon, the bell and the round avatar (account menu).
 * Row 2 (from 1024px): the underlined tab navigation (TopNav); in Attendance & HR the entity switch sits at its right.
 * Below 1024px the menus open as a slide-in panel from ☰.
 * @param {{ onOpenPalette: () => void, onOpenMenu: () => void, menuOpen: boolean }} props
 */
export function Header({ onOpenPalette, onOpenMenu, menuOpen }) {
  const { notifications, account, activePath, app, all, canSwitchApp } = useNav();
  const { hasPermission } = useAuth();
  // Attendance & HR: the global entity switch (2026-12-02). People without the workspace switch see it on HR access.
  const hrWorkspace = hasPermission('hrms.view') && (!canSwitchApp || app === 'hrms');
  return (
    <header className="glass-strong sticky top-0 z-40 border-b border-line">
      <div className="mx-auto w-full max-w-[1560px] px-4 pt-3.5 sm:px-7 max-lg:pb-3.5">
        <div className="flex items-center gap-3.5">
          <button
            type="button"
            onClick={onOpenMenu}
            aria-label="Open menu"
            aria-expanded={menuOpen}
            aria-haspopup="dialog"
            className={`${iconButton()} lg:hidden`}
          >
            <Icon name="menu" size={20} />
          </button>
          {/* The spoken name is the visible logo text plus "home" (WCAG 2.5.3: name contains the visible text). */}
          <Link
            to="/"
            className={`shrink-0 items-center rounded-lg p-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
              canSwitchApp ? 'hidden sm:flex' : 'flex'
            }`}
          >
            <span className="md:hidden">
              <Brand compact />
            </span>
            <span className="hidden md:block">
              <Brand />
            </span>
            <span className="sr-only">, home</span>
          </Link>
          <div className="flex min-w-0 flex-1 justify-center">
            {canSwitchApp && <WorkspaceSwitcher app={app} all={all} />}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <div className="hidden xl:block">
              <SearchButton onOpen={onOpenPalette} />
            </div>
            <button
              type="button"
              onClick={onOpenPalette}
              aria-label="Search pages"
              className={`${iconButton()} xl:hidden`}
            >
              <Icon name="search" size={20} />
            </button>
            <ThemeMenu />
            {notifications && <NotificationBell active={activePath === notifications.to} />}
            <AccountMenu items={account} activePath={activePath} />
          </div>
        </div>
        <div className="mt-2 hidden items-end gap-4 lg:flex">
          <div className="min-w-0 flex-1">
            <TopNav />
          </div>
          {hrWorkspace && (
            <div className="shrink-0 pb-2">
              <HeaderEntitySwitch />
            </div>
          )}
        </div>
        {hrWorkspace && (
          <div className="mt-3 lg:hidden">
            <HeaderEntitySwitch />
          </div>
        )}
      </div>
    </header>
  );
}
