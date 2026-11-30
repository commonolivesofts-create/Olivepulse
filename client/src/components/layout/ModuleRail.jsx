import { Link } from 'react-router';
import { Activity } from 'lucide-react';
import { ICON } from '../ui/iconSizes.js';
import { startOf } from './modules.js';

/**
 * The dark module rail (Grove, Stage 16B): the logo and one 40px button per module the person can open. A button
 * opens the module's first page; the current module carries the lime pulse mark. Shown from 1024px.
 * @param {{ modules: object[], current: object | null }} props
 */
export function ModuleRail({ modules, current }) {
  return (
    <nav
      aria-label="Modules"
      className="sticky top-0 hidden h-screen flex-col items-center gap-1 bg-rail py-3 text-on-rail lg:flex"
    >
      <Link
        to="/"
        aria-label="OlivePulse home"
        className="mb-3 flex size-[40px] items-center justify-center rounded-md bg-pulse text-rail focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pulse"
      >
        <Activity size={ICON.feature} strokeWidth={2.25} aria-hidden="true" />
      </Link>
      <ul className="flex flex-col gap-1">
        {modules.map((module) => {
          const Icon = module.icon;
          const active = module.key === current?.key;
          return (
            <li key={module.key}>
              <Link
                to={startOf(module)}
                aria-label={module.label}
                aria-current={active ? 'true' : undefined}
                title={module.label}
                className={`relative flex size-[40px] items-center justify-center rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pulse ${
                  active
                    ? 'bg-on-rail/12 text-on-rail before:absolute before:top-2.5 before:bottom-2.5 before:-left-2.5 before:w-[3px] before:rounded-full before:bg-pulse'
                    : 'text-on-rail-muted hover:bg-on-rail/8 hover:text-on-rail'
                }`}
              >
                <Icon size={ICON.nav} aria-hidden="true" />
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
