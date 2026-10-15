import { NavLink } from 'react-router';
import { useAuth } from '../../features/auth/authContext.js';
import { visibleSections } from './navItems.js';

/** Navigation links grouped in sections. Used in the desktop sidebar and the mobile drawer. */
export function SidebarNav({ onNavigate }) {
  const { me, hasPermission } = useAuth();

  return (
    <nav aria-label="Main" className="flex flex-col gap-5 px-3 py-4">
      {visibleSections(me, hasPermission).map((section) => (
        <div key={section.label ?? 'main'}>
          {section.label && (
            <p className="mb-1 px-2 text-[12px] font-medium tracking-wide text-ink-muted uppercase">{section.label}</p>
          )}
          <ul className="flex flex-col gap-0.5">
            {section.items.map(({ to, label, icon: Icon, end }) => (
              <li key={to}>
                <NavLink
                  to={to}
                  end={end}
                  onClick={onNavigate}
                  className={({ isActive }) =>
                    `flex h-9 items-center gap-2.5 rounded-md px-2 font-medium transition-colors max-lg:h-11 ${
                      isActive ? 'bg-primary-soft text-primary' : 'text-ink-muted hover:bg-surface-alt hover:text-ink'
                    }`
                  }
                >
                  <Icon size={17} strokeWidth={1.75} aria-hidden="true" />
                  {label}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}
