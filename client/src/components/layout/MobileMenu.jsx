import { useEffect, useRef } from 'react';
import { Search } from 'lucide-react';
import { Sidebar } from './Sidebar.jsx';

/**
 * The sidebar as a slide-in panel below 1024px (Stage 19), opened by the header's ☰ button. A native modal <dialog>:
 * the focus stays inside, Escape or a click on the dimmed page closes it, and the focus goes back to the ☰ button.
 * Rendered only while open.
 * "Search pages" at the top closes the menu and opens the command palette (Stage 18I).
 * @param {{ onClose: () => void, onOpenPalette: () => void }} props
 */
export function MobileSidebar({ onClose, onOpenPalette }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement;
    dialog.showModal();
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected && document.activeElement === document.body) {
        opener.focus();
      }
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label="Menu"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === ref.current) onClose();
      }}
      className="m-0 mr-auto h-dvh max-h-none w-[280px] max-w-[88vw] overflow-visible bg-transparent p-2 text-ink open:animate-dialog-in backdrop:bg-scrim/40 backdrop:animate-fade-in"
    >
      <div className="flex h-full flex-col gap-2">
        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenPalette();
          }}
          className="glass flex h-touch w-full shrink-0 items-center gap-2.5 rounded-xl px-3 text-ink-muted transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <Search className="size-4" aria-hidden="true" />
          Search pages
        </button>
        <div className="min-h-0 flex-1">
          <Sidebar onClose={onClose} onNavigate={onClose} />
        </div>
      </div>
    </dialog>
  );
}
