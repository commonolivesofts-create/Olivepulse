import { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';
import { Button } from './Button.jsx';

/**
 * Modal dialog built on the native <dialog> element, which traps focus and closes on Escape.
 * Shadowless: a thin border and a dimmed backdrop separate it from the page.
 * @param {{ open: boolean, onClose: () => void, title: string, description?: string,
 *           children: import('react').ReactNode, footer?: import('react').ReactNode }} props
 */
export function Dialog({ open, onClose, title, description, children, footer }) {
  const ref = useRef(null);
  // Unique per dialog: a password dialog can open on top of another dialog.
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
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
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-lg border border-line bg-surface p-0 text-ink backdrop:bg-side/45"
    >
      {open && (
        <div>
          <header className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
            <div>
              <h2 id={titleId} className="text-[16px] font-semibold">
                {title}
              </h2>
              {description && <p className="text-[13px] text-ink-muted">{description}</p>}
            </div>
            <Button variant="ghost" icon={X} iconOnly label="Close" onClick={onClose} className="-mt-1 -mr-2" />
          </header>
          <div className="px-4 py-4">{children}</div>
          {footer && (
            <footer className="flex flex-wrap justify-end gap-2 border-t border-line bg-surface-alt/60 px-4 py-3">
              {footer}
            </footer>
          )}
        </div>
      )}
    </dialog>
  );
}
