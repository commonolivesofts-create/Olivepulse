import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

/**
 * Modal dialog built on the native <dialog> element, which traps focus and closes on Escape.
 * Shadowless: a thin border and a dimmed backdrop separate it from the page.
 * @param {{ open: boolean, onClose: () => void, title: string, description?: string,
 *           children: import('react').ReactNode, footer?: import('react').ReactNode }} props
 */
export function Dialog({ open, onClose, title, description, children, footer }) {
  const ref = useRef(null);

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
      aria-labelledby="dialog-title"
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-lg border border-line bg-surface p-0 text-ink backdrop:bg-ink/30"
    >
      {open && (
        <div>
          <header className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
            <div>
              <h2 id="dialog-title" className="font-semibold">
                {title}
              </h2>
              {description && <p className="text-[13px] text-ink-muted">{description}</p>}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="-mr-1 flex size-8 items-center justify-center rounded-md text-ink-muted hover:bg-surface-alt"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </header>
          <div className="px-4 py-4">{children}</div>
          {footer && <footer className="flex justify-end gap-2 border-t border-line px-4 py-3">{footer}</footer>}
        </div>
      )}
    </dialog>
  );
}
