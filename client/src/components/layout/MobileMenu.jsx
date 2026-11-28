import { useEffect, useRef } from 'react';
import { Search, X } from 'lucide-react';
import { ICON } from '../ui/iconSizes.js';
import { SignOutButton } from './AccountMenu.jsx';
import { AppSwitch } from './AppSwitch.jsx';
import { Brand } from './Brand.jsx';
import { MenuLink } from './NavMenu.jsx';
import { ThemeToggle } from './ThemeToggle.jsx';
import { useNav } from './useNav.js';

/**
 * The full-screen menu on phones and small windows (below 1024px), opened by the menu button of the top bar.
 * A native modal <dialog>: the focus stays inside and Escape closes it; the focus then goes back to the menu
 * button. Every row is 44px high. Rendered only while open.
 * @param {{ onClose: () => void, onSearch: () => void }} props  onSearch opens the command palette
 */
export function MobileMenu({ onClose, onSearch }) {
  const { groups, account, activePath, all, app, canSwitchApp } = useNav();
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

  const sections = [...groups, { label: 'My account', items: account }];
  return (
    <dialog
      ref={ref}
      aria-label="Menu"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="m-0 h-dvh max-h-none w-full max-w-none bg-surface p-0 text-ink backdrop:bg-scrim/50"
    >
      <div className="flex h-full flex-col">
        <div className="flex h-16 shrink-0 items-center justify-between gap-2 border-b border-line px-4">
          <Brand />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close menu"
            className="flex size-touch items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-surface-alt hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <X size={ICON.feature} aria-hidden="true" />
          </button>
        </div>
        <div className="flex shrink-0 items-center gap-2 border-b border-line px-4 py-3">
          <button
            type="button"
            onClick={onSearch}
            className="flex h-touch flex-1 items-center gap-2 rounded-full border border-line bg-surface-alt px-4 text-ink-muted transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <Search aria-hidden="true" />
            Search pages
          </button>
          <ThemeToggle />
        </div>
        {canSwitchApp && (
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line px-4 py-3">
            <span className="font-mono text-overline tracking-wider text-ink-muted uppercase">App</span>
            <AppSwitch app={app} all={all} onSwitched={onClose} />
          </div>
        )}
        <nav aria-label="Main" className="flex-1 overflow-y-auto px-3 py-4">
          <div className="flex flex-col gap-5">
            {sections.map((section) => (
              <section
                key={section.label}
                aria-labelledby={`mobile-nav-${section.label.toLowerCase().replaceAll(' ', '-')}`}
              >
                <h2
                  id={`mobile-nav-${section.label.toLowerCase().replaceAll(' ', '-')}`}
                  className="mb-1 px-3 font-mono text-overline font-normal tracking-wider text-ink-muted uppercase"
                >
                  {section.label}
                </h2>
                <ul className="flex flex-col gap-0.5">
                  {section.items.map((item) => (
                    <li key={item.to}>
                      <MenuLink item={item} active={item.to === activePath} onNavigate={onClose} tall />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            <SignOutButton tall />
          </div>
        </nav>
      </div>
    </dialog>
  );
}
