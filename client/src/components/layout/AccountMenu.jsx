import { useState } from 'react';
import { LoaderCircle, LogOut } from '../ui/symbols.jsx';
import { useAuth } from '../../features/auth/authContext.js';
import { Avatar } from '../ui/Avatar.jsx';
import { initialsOf } from '../../utils/initials.js';
import { MenuLink, NavMenu } from './NavMenu.jsx';

/** "Sign out" as a menu row (avatar menu and phone menu). Shows a spinner while signing out. */
export function SignOutButton({ tall = false }) {
  const { logout } = useAuth();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      aria-busy={busy || undefined}
      onClick={async () => {
        setBusy(true);
        await logout();
      }}
      className={`flex ${tall ? 'h-touch' : 'h-item'} w-full items-center gap-2.5 rounded-full px-3 text-ink transition-colors hover:bg-surface-alt focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary aria-busy:cursor-wait`}
    >
      {busy ? (
        <LoaderCircle className="animate-spin text-ink-muted" aria-hidden="true" />
      ) : (
        <LogOut className="text-ink-muted" aria-hidden="true" />
      )}
      Sign out
      {busy && <span className="sr-only">, signing out</span>}
    </button>
  );
}

/**
 * The account button at the right of the header (Stage 19: avatar, name and role): the "My account" pages and
 * Sign out. Accent ring while one of the account pages is open.
 * @param {{ items: object[], activePath: string | null }} props
 */
export function AccountMenu({ items, activePath }) {
  const { me } = useAuth();
  const onAccountPage = items.some((item) => item.to === activePath);
  return (
    <NavMenu
      align="right"
      panelClassName="w-64"
      // The name starts with the visible initials, so voice control ("click TP") works (WCAG 2.5.3).
      buttonLabel={`${initialsOf(me.employee.displayName)}, account menu for ${me.employee.displayName}`}
      buttonClassName={(open) =>
        `flex size-[40px] items-center justify-center rounded-full transition-shadow max-sm:size-touch focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary ${
          onAccountPage || open
            ? 'shadow-[0_0_0_2px_var(--color-app),0_0_0_3.5px_var(--color-fill)]'
            : 'shadow-[0_0_0_2px_var(--color-app),0_0_0_3.5px_var(--color-line-strong)]'
        }`
      }
      title={`${me.employee.displayName} · ${me.role.name}`}
      // Stage 20 (mockup v2): a round avatar with a ring; name and role in the tooltip and at the top of the menu.
      label={<Avatar name={me.employee.displayName} size="header" />}
    >
      {(close) => (
        <>
          <div className="border-b border-line px-3 pt-1.5 pb-3">
            <p className="font-medium text-ink">{me.employee.displayName}</p>
            <p className="font-mono text-caption text-ink-muted">
              {me.role.name} · {me.employee.employeeCode}
            </p>
          </div>
          <ul className="flex flex-col gap-0.5 pt-1.5">
            {items.map((item) => (
              <li key={item.to}>
                <MenuLink item={item} active={item.to === activePath} onNavigate={close} />
              </li>
            ))}
          </ul>
          <div className="mt-1.5 border-t border-line pt-1.5">
            <SignOutButton />
          </div>
        </>
      )}
    </NavMenu>
  );
}
