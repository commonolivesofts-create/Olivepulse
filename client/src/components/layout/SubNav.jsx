import { Link } from 'react-router';

/**
 * One page in a menu section: 32px high (44px on phones), navy when it is the current page (also on its sub-pages).
 */
export function SubNavLink({ item, active, onNavigate }) {
  return (
    <Link
      to={item.to}
      aria-current={active ? 'page' : undefined}
      onClick={onNavigate}
      className={`flex h-[32px] items-center rounded-sm px-2.5 transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary max-sm:h-touch ${
        active ? 'bg-primary-soft font-semibold text-primary' : 'text-ink-muted hover:bg-surface-alt hover:text-ink'
      }`}
    >
      <span className="truncate">{item.label}</span>
    </Link>
  );
}

/**
 * The sections of a module inside the slide-in menu: a small uppercase heading and its pages.
 * `idPrefix` keeps the heading ids unique.
 */
export function ModuleSections({ module, activePath, onNavigate, idPrefix = 'menu' }) {
  return (
    <div className="flex flex-col gap-2">
      {module.sections.map((section) => {
        const id = `${idPrefix}-${module.key}-${section.label.toLowerCase().replaceAll(' ', '-')}`;
        return (
          <section key={section.label} aria-labelledby={id}>
            <h3 id={id} className="mb-0.5 px-2.5 text-overline font-bold tracking-wider text-ink-muted uppercase">
              {section.label}
            </h3>
            <ul className="flex flex-col gap-px">
              {section.items.map((item) => (
                <li key={item.to}>
                  <SubNavLink item={item} active={item.to === activePath} onNavigate={onNavigate} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
