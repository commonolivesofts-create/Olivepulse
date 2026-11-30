import { Link } from 'react-router';
import { Ellipsis } from 'lucide-react';
import { ICON } from '../ui/iconSizes.js';
import { startOf } from './modules.js';

/**
 * The tab bar on phones and small windows (below 1024px, Grove Stage 16B): the first four modules the person can
 * open and a More button for the full menu. 56px high plus the phone's safe area.
 * @param {{ modules: object[], current: object | null, onOpenMenu: () => void }} props
 */
export function BottomBar({ modules, current, onOpenMenu }) {
  const tabs = modules.slice(0, 4);
  const tab =
    'flex min-h-[56px] flex-1 flex-col items-center justify-center gap-0.5 text-caption transition-colors ' +
    'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary';
  return (
    <nav
      aria-label="Modules"
      className="fixed inset-x-0 bottom-0 z-40 flex border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      {tabs.map((module) => {
        const Icon = module.icon;
        const active = module.key === current?.key;
        return (
          <Link
            key={module.key}
            to={startOf(module)}
            aria-current={active ? 'true' : undefined}
            className={`${tab} ${active ? 'font-bold text-primary' : 'text-ink-muted hover:text-ink'}`}
          >
            <Icon size={ICON.nav} aria-hidden="true" />
            {module.short ?? module.label}
          </Link>
        );
      })}
      <button type="button" onClick={onOpenMenu} className={`${tab} text-ink-muted hover:text-ink`}>
        <Ellipsis size={ICON.nav} aria-hidden="true" />
        More
      </button>
    </nav>
  );
}
