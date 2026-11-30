import { Link } from 'react-router';
import { Menu } from 'lucide-react';
import { ICON } from '../ui/iconSizes.js';
import { AccountMenu } from './AccountMenu.jsx';
import { Brand } from './Brand.jsx';
import { SearchButton } from './CommandPalette.jsx';
import { NotificationBell } from './NotificationBell.jsx';
import { ThemeToggle } from './ThemeToggle.jsx';
import { WorkspaceSwitcher } from './WorkspaceSwitcher.jsx';
import { iconButton } from './shellStyles.js';
import { useNav } from './useNav.js';

/**
 * The header above every page (Stage 18B): quiet and flat, 48px (56px on phones), on the page's surface with a
 * hairline below. Below 1024px a ☰ button opens the sidebar as a slide-in panel (on wide screens the sidebar is
 * always there). Then search (Ctrl K), the [ Task Operations | Attendance & HR ] switch for Admins with both apps,
 * and on the right the theme switch, the bell and the account menu.
 * @param {{ onOpenPalette: () => void, onOpenMenu: () => void, menuOpen: boolean }} props
 */
export function Header({ onOpenPalette, onOpenMenu, menuOpen }) {
  const { notifications, account, activePath, app, all, canSwitchApp } = useNav();
  return (
    <header className="glass-strong sticky top-0 z-40 flex h-[56px] shrink-0 items-center gap-2 border-x-0 border-t-0 px-2 sm:h-[48px] sm:px-4">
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
        className={`shrink-0 items-center rounded-sm p-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary lg:hidden ${
          canSwitchApp ? 'hidden sm:flex' : 'flex'
        }`}
      >
        <Brand />
      </Link>
      <div className="hidden md:block">
        <SearchButton onOpen={onOpenPalette} />
      </div>
      {canSwitchApp && (
        <div className="md:ml-auto">
          <WorkspaceSwitcher app={app} all={all} />
        </div>
      )}
      <div className={`flex items-center gap-0.5 ${canSwitchApp ? 'ml-auto md:ml-2' : 'ml-auto'}`}>
        <ThemeToggle />
        {notifications && <NotificationBell active={activePath === notifications.to} />}
        <AccountMenu items={account} activePath={activePath} />
      </div>
    </header>
  );
}
