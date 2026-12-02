import { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';
import { Button } from './Button.jsx';

/**
 * Modal dialog built on the native <dialog> element, which traps focus and closes on Escape.
 * Grove (Stage 16C): 14px corners, a thin border and a dimmed backdrop. It fades in (instant with reduced motion).
 * `drawer` turns it into a full-height panel on the right (a quick look at a record next to a list); same focus
 * handling, Escape and Close.
 * @param {{ open: boolean, onClose: () => void, title: string, description?: string, drawer?: boolean,
 *           children: import('react').ReactNode, footer?: import('react').ReactNode }} props
 */
export function Dialog({ open, onClose, title, description, children, footer, drawer = false }) {
  const ref = useRef(null);
  // Unique per dialog: a password dialog can open on top of another dialog.
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return undefined;
    if (!open) {
      if (dialog.open) dialog.close();
      return undefined;
    }
    // Remember what had focus, to give it back when the dialog closes — also when the page removes the
    // dialog completely, where the browser alone would send focus to the top of the page (5D-2, WCAG 2.4.3).
    const opener = document.activeElement;
    if (!dialog.open) dialog.showModal();
    // Start in the first field (or the first button of the content), not on the Close button in the corner.
    const first = dialog.querySelector('[data-autofocus], input:not([type="hidden"]), select, textarea');
    first?.focus();
    return () => {
      if (!(opener instanceof HTMLElement)) return;
      // The opener can be disabled for a moment (e.g. a button showing "loading" while the dialog was open):
      // try again for a few frames until it can take the focus.
      let tries = 0;
      const giveBack = () => {
        if (!opener.isConnected) return;
        if (!opener.disabled) opener.focus();
        else if (tries++ < 20) requestAnimationFrame(giveBack);
      };
      giveBack();
    };
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      aria-labelledby={titleId}
      className={`${
        drawer
          ? 'mt-0 mr-0 mb-0 ml-auto h-dvh max-h-none w-full max-w-[420px] rounded-l-3xl'
          : 'm-auto w-[calc(100%-2rem)] max-w-md rounded-3xl'
      } op-float border border-glass-line bg-surface p-0 text-ink open:animate-dialog-in backdrop:bg-scrim/50 backdrop:animate-fade-in`}
    >
      {open && (
        <div className={drawer ? 'flex h-full flex-col [&>div]:flex-1 [&>div]:overflow-y-auto' : undefined}>
          <header className="flex items-start justify-between gap-3 border-b border-line/70 px-5 pt-4 pb-3">
            <div>
              <h2 id={titleId} className="text-[17px] font-bold tracking-tight">
                {title}
              </h2>
              {description && <p className="mt-0.5 text-small text-ink-muted">{description}</p>}
            </div>
            <Button variant="ghost" icon={X} iconOnly label="Close" onClick={onClose} className="-mt-1 -mr-2" />
          </header>
          <div className="px-5 py-4">{children}</div>
          {footer && (
            <footer className="flex flex-wrap justify-end gap-2 border-t border-line/70 bg-surface-alt/50 px-5 py-3">
              {footer}
            </footer>
          )}
        </div>
      )}
    </dialog>
  );
}
