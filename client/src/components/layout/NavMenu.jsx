import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';

/** A menu link: amber when it is the current page (also on its sub-pages). 36px high; `tall` = 44px (phones). */
export function MenuLink({ item, active, onNavigate, tall = false }) {
  const Icon = item.icon;
  return (
    <Link
      to={item.to}
      aria-current={active ? 'page' : undefined}
      onClick={onNavigate}
      className={`flex ${tall ? 'h-touch' : 'h-item'} items-center gap-2.5 rounded-full px-3 whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary ${
        active ? 'bg-primary-soft font-medium text-primary' : 'text-ink hover:bg-surface-alt'
      }`}
    >
      <Icon aria-hidden="true" className={active ? 'text-primary' : 'text-ink-muted'} />
      {item.label}
    </Link>
  );
}

/**
 * A button in the top bar that opens a dropdown of links (a disclosure, the pattern for site navigation).
 * Keyboard: Enter/Space opens or closes it; ↓ / ↑ open it on the first / last link and move between the links;
 * Home / End jump; Escape closes it and puts the focus back on the button; Tab out or a click outside closes it.
 * @param {{ label: import('react').ReactNode, buttonLabel?: string, active?: boolean,
 *           buttonClassName: (open: boolean) => string, align?: 'left'|'right', panelClassName?: string,
 *           children: (close: () => void) => import('react').ReactNode }} props
 *   `children` gets `close`, to call after a link is chosen.
 */
export function NavMenu({
  label,
  buttonLabel,
  buttonClassName,
  align = 'left',
  panelClassName = 'w-60',
  title,
  children,
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const buttonRef = useRef(null);
  const panelRef = useRef(null);
  const focusOnOpen = useRef(null); // 'first' | 'last' — set by the arrow keys
  const panelId = useId();

  const links = () => [...(panelRef.current?.querySelectorAll('a[href], button:not([disabled])') ?? [])];

  useEffect(() => {
    if (!open) return undefined;
    if (focusOnOpen.current) {
      const all = links();
      (focusOnOpen.current === 'last' ? all.at(-1) : all[0])?.focus();
      focusOnOpen.current = null;
    }
    const onPointer = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    return () => document.removeEventListener('pointerdown', onPointer);
  }, [open]);

  const close = () => setOpen(false);

  const onButtonKeyDown = (event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      event.stopPropagation(); // the wrapper would otherwise move one link further
      const where = event.key === 'ArrowDown' ? 'first' : 'last';
      if (open) {
        const all = links();
        (where === 'last' ? all.at(-1) : all[0])?.focus();
      } else {
        focusOnOpen.current = where;
        setOpen(true);
      }
    }
  };

  const onKeyDown = (event) => {
    if (!open) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      buttonRef.current?.focus();
      return;
    }
    const all = links();
    const index = all.indexOf(document.activeElement);
    if (index === -1) return;
    const moves = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: all.length - 1 };
    if (event.key in moves) {
      event.preventDefault();
      all[(moves[event.key] + all.length) % all.length].focus();
    }
  };

  return (
    // The keys are handled on the wrapper so they work on the button and on every link inside.
    <div
      ref={rootRef}
      className="relative"
      onKeyDown={onKeyDown}
      onBlur={(event) => {
        if (open && !rootRef.current?.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={buttonLabel}
        title={title}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={onButtonKeyDown}
        className={buttonClassName(open)}
      >
        {label}
      </button>
      <div
        ref={panelRef}
        id={panelId}
        hidden={!open}
        className={`op-menu op-float absolute top-full z-50 mt-3 rounded-2xl border border-line bg-raised p-1.5 ${
          align === 'right' ? 'right-0' : 'left-0'
        } ${panelClassName}`}
      >
        {open && children(close)}
      </div>
    </div>
  );
}
