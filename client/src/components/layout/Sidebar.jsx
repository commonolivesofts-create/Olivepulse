import { NavLink } from 'react-router';
import { useAuth } from '../../features/auth/authContext.js';
import { ICON } from '../ui/iconSizes.js';
import { visibleSections } from './navItems.js';

/**
 * Navigation links grouped in sections, on the deep-ink sidebar.
 * Used in the desktop sidebar and the mobile drawer. Items are 36px high (44px on touch screens).
 */
export function SidebarNav({ onNavigate }) {
  const { me, hasPermission } = useAuth();

  return (
    <nav aria-label="Main" className="flex flex-col gap-5 px-3 py-4">
      {visibleSections(me, hasPermission).map((section) => (
        <div key={section.label ?? 'main'}>
          {section.label && (
            <p className="mb-1.5 px-2.5 text-overline font-semibold tracking-widest text-side-muted uppercase">
              {section.label}
            </p>
          )}
          <ul className="flex flex-col gap-0.5">
            {section.items.map(({ to, label, icon: Icon, end }) => (
              <li key={to}>
                <NavLink
                  to={to}
                  end={end}
                  onClick={onNavigate}
                  className={({ isActive }) =>
                    `group flex h-9 items-center gap-3 rounded-lg px-2.5 font-medium transition-colors max-lg:h-touch focus-visible:outline-side-accent ${
                      isActive ? 'bg-side-active text-white' : 'text-side-text hover:bg-side-active/60 hover:text-white'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <Icon
                        size={ICON.nav}
                        aria-hidden="true"
                        className={isActive ? 'text-side-accent' : 'text-side-muted group-hover:text-side-text'}
                      />
                      {label}
                    </>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}
