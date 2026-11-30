import { Link } from 'react-router';
import { ArrowLeftRight, Menu } from 'lucide-react';
import { ICON } from '../ui/iconSizes.js';
import { AccountMenu } from './AccountMenu.jsx';
import { Brand } from './Brand.jsx';
import { SearchButton } from './CommandPalette.jsx';
import { NotificationBell } from './NotificationBell.jsx';
import { ThemeToggle } from './ThemeToggle.jsx';
import { iconButton } from './shellStyles.js';
import { useNav } from './useNav.js';

/**
 * The navy header above every page (Stage 17B), 46px (56px on phones): the menu button (☰ opens the slide-in menu),
 * the logo, the current app for people with both apps, search (Ctrl K), Switch app, theme switch, bell and account.
 * `op-onrail` gives the shared controls inside it their navy-band colours.
 * @param {{ onOpenPalette: () => void, onOpenMenu: () => void, menuOpen: boolean }} props
 */
export function Header({ onOpenPalette, onOpenMenu, menuOpen }) {
  const { notifications, account, activePath, app, canSwitchApp } = useNav();
  return (
    <header className="op-onrail sticky top-0 z-40 flex h-[56px] items-center gap-1.5 bg-rail px-2 text-ink sm:h-[46px] sm:px-3">
      <button
        type="button"
        onClick={onOpenMenu}
        aria-label="Open menu"
        aria-expanded={menuOpen}
        aria-haspopup="dialog"
        className={iconButton()}
      >
        <Menu size={ICON.feature} aria-hidden="true" />
      </button>
      <Link
        to="/"
        aria-label="OlivePulse home"
        className="flex shrink-0 items-center rounded-md p-1 max-sm:min-h-touch focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        <Brand />
      </Link>
      {canSwitchApp && (
        <span className="rounded-full bg-surface-alt px-2 py-0.5 text-caption font-bold text-ink">
          {app === 'hrms' ? 'HRMS' : 'Tasks'}
        </span>
      )}
      <div className="ml-3 hidden md:block">
        <SearchButton onOpen={onOpenPalette} />
      </div>
      <div className="ml-auto flex items-center gap-0.5">
        {canSwitchApp && (
          <Link
            to="/choose-app?pick=1"
            aria-label="Switch app"
            title="Switch app"
            className={iconButton()}
          >
            <ArrowLeftRight size={ICON.nav} aria-hidden="true" />
          </Link>
        )}
        <ThemeToggle />
        {notifications && <NotificationBell active={activePath === notifications.to} />}
        <AccountMenu items={account} activePath={activePath} />
      </div>
    </header>
  );
}
