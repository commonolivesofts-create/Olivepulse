import { useEffect, useRef } from 'react';
import { Link } from 'react-router';
import { ArrowLeftRight, ChevronRight, X } from 'lucide-react';
import { ICON } from '../ui/iconSizes.js';
import { SignOutButton } from './AccountMenu.jsx';
import { Brand } from './Brand.jsx';
import { buildModules } from './modules.js';
import { iconButton } from './shellStyles.js';
import { ModuleSections } from './SubNav.jsx';
import { useNav } from './useNav.js';

/**
 * The slide-in menu (Stage 17B): hidden until the header's ☰ button is clicked, on every screen size. A native modal
 * <dialog> on the left: the focus stays inside, Escape or a click on the dimmed page closes it, and the focus goes
 * back to the ☰ button. Every module the person can open is a fold-out group (the current one open), then
 * My account and Sign out. Rendered only while open.
 * @param {{ onClose: () => void }} props
 */
export function MobileMenu({ onClose }) {
  const { modules, module: current, account: accountItems, activePath, app, canSwitchApp } = useNav();
  // My account without Notifications: the bell stays in the header.
  const { account } = buildModules([], accountItems, null);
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

  const groups = [...modules, account];
  return (
    <dialog
      ref={ref}
      aria-label="Menu"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      // A click on the dimmed page (the dialog's own box outside the panel) closes it.
      onClick={(event) => {
        if (event.target === ref.current) onClose();
      }}
      className="m-0 mr-auto h-dvh max-h-none w-[300px] max-w-[88vw] rounded-r-3xl border-r border-line bg-surface p-0 text-ink open:animate-dialog-in backdrop:bg-scrim/50 backdrop:animate-fade-in"
    >
      <div className="flex h-full flex-col">
        <div className="op-onrail flex h-[56px] shrink-0 items-center gap-1.5 bg-rail px-2 text-ink sm:h-[46px]">
          <button type="button" onClick={onClose} aria-label="Close menu" className={iconButton()}>
            <X size={ICON.feature} aria-hidden="true" />
          </button>
          <Brand />
          {canSwitchApp && (
            <span className="ml-1 rounded-full bg-surface-alt px-2 py-0.5 text-caption font-bold">
              {app === 'hrms' ? 'HRMS' : 'Tasks'}
            </span>
          )}
        </div>

        <nav aria-label="Main" className="flex-1 overflow-y-auto px-2 py-2">
          <ul className="flex flex-col gap-0.5">
            {groups.map((group) => (
              <li key={group.key}>
                <details open={group.key === current?.key} className="group/menu">
                  <summary className="flex h-[36px] cursor-pointer list-none items-center gap-2.5 rounded-sm px-2 font-bold text-ink transition-colors hover:bg-surface-alt focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary max-sm:h-touch [&::-webkit-details-marker]:hidden">
                    <span className="flex size-[24px] items-center justify-center rounded-md bg-primary-soft text-primary">
                      <group.icon size={14} aria-hidden="true" />
                    </span>
                    <span className="flex-1">{group.label}</span>
                    <ChevronRight
                      size={ICON.inline}
                      aria-hidden="true"
                      className="text-ink-muted transition-transform group-open/menu:rotate-90"
                    />
                  </summary>
                  <div className="pt-1 pb-2 pl-8">
                    <ModuleSections module={group} activePath={activePath} onNavigate={onClose} idPrefix="menu" />
                  </div>
                </details>
              </li>
            ))}
          </ul>
        </nav>

        <div className="flex shrink-0 flex-col gap-1 border-t border-line p-2">
          {canSwitchApp && (
            <Link
              to="/choose-app?pick=1"
              onClick={onClose}
              className="flex h-[36px] items-center gap-2.5 rounded-sm px-3 text-ink transition-colors hover:bg-surface-alt focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary max-sm:h-touch"
            >
              <ArrowLeftRight size={ICON.control} aria-hidden="true" className="text-ink-muted" />
              Switch app
            </Link>
          )}
          <SignOutButton />
        </div>
      </div>
    </dialog>
  );
}
