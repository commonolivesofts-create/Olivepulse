import { useEffect, useState } from 'react';
import { Icon } from './Icon.jsx';
import { renderIcon } from './renderIcon.jsx';

/*
 * Stage 21F — the settings layout of the v2 mockup: a section menu on the left (214px, sticky) and the sections on
 * the right. The menu marks the section in view (IntersectionObserver) and jumps to a section on click; below 1024px
 * it becomes a row of chips above the sections. Docs: docs/architecture/design-system.md.
 * @param {{ sections: { id: string, label: string, icon?: string }[], children: import('react').ReactNode }} props
 */
export function SettingsLayout({ sections, children }) {
  const [current, setCurrent] = useState(sections[0]?.id);
  const ids = sections.map((s) => s.id).join(',');

  useEffect(() => {
    const els = ids
      .split(',')
      .map((id) => document.getElementById(id))
      .filter(Boolean);
    if (!els.length || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setCurrent(visible[0].target.id);
      },
      { rootMargin: '-140px 0px -55% 0px' },
    );
    els.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [ids]);

  const jump = (id) => (event) => {
    event.preventDefault();
    setCurrent(id);
    const el = document.getElementById(id);
    el?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    el?.focus({ preventScroll: true });
  };

  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[214px_minmax(0,1fr)]">
      <nav aria-label="Sections" className="op-up lg:sticky lg:top-[120px]">
        <ul className="flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:rounded-[20px] lg:border lg:border-line lg:bg-surface lg:p-2 lg:pb-2 lg:shadow-[0_14px_34px_-22px_var(--color-glass-shadow)]">
          {sections.map((s) => {
            const on = s.id === current;
            return (
              <li key={s.id} className="shrink-0">
                <a
                  href={`#${s.id}`}
                  onClick={jump(s.id)}
                  aria-current={on ? 'location' : undefined}
                  className={`flex items-center gap-2.5 rounded-[11px] px-3 py-2.5 text-[13px] font-medium whitespace-nowrap transition-colors max-lg:border max-lg:border-line focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary ${
                    on ? 'bg-surface-alt text-ink' : 'text-ink-muted hover:bg-surface-alt hover:text-ink'
                  }`}
                >
                  {s.icon && <Icon name={s.icon} size={19} fill={on} className={on ? 'text-primary' : ''} />}
                  {s.label}
                </a>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="flex min-w-0 flex-col gap-4">{children}</div>
    </div>
  );
}

/**
 * A section of a settings page: an anchor (id) the menu jumps to, with a heading and the content. Focusable
 * (tabIndex -1) so the jump moves keyboard focus there too.
 */
export function SettingsSection({ id, title, description, icon, actions, children }) {
  return (
    <section
      id={id}
      tabIndex={-1}
      aria-labelledby={`${id}-title`}
      className="op-up scroll-mt-[130px] rounded-[20px] border border-line bg-surface px-[22px] pt-5 pb-5 shadow-[0_14px_34px_-22px_var(--color-glass-shadow)] outline-none"
    >
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          {icon && (
            <span className="flex size-[30px] shrink-0 items-center justify-center rounded-[9px] bg-surface-alt text-primary">
              {renderIcon(icon, { size: 18 })}
            </span>
          )}
          <div className="min-w-0">
            <h2 id={`${id}-title`} className="font-sans text-[15px] font-semibold tracking-normal text-ink">
              {title}
            </h2>
            {description && <p className="mt-1 text-[12.5px] text-ink-muted">{description}</p>}
          </div>
        </div>
        {actions}
      </header>
      {/* A size container, so field grids inside can use @lg / @3xl columns (as inside Panel). */}
      <div className="@container">{children}</div>
    </section>
  );
}

/** A labelled row inside a settings section: what the setting is on the left, its control on the right. */
export function SettingRow({ label, hint, children }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-line py-3.5 first:border-t-0 first:pt-0">
      <div className="min-w-0 basis-72">
        <p className="text-[13.5px] font-semibold text-ink">{label}</p>
        {hint && <p className="mt-0.5 text-[12px] text-ink-muted">{hint}</p>}
      </div>
      <div className="flex shrink-0 items-center gap-2">{children}</div>
    </div>
  );
}
