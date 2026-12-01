import { Suspense, useEffect, useRef, useState } from 'react';
import { Outlet, useLocation } from 'react-router';
import { PageSkeleton } from '../ui/Spinner.jsx';
import { CommandPalette } from './CommandPalette.jsx';
import { Header } from './Header.jsx';
import { MobileSidebar } from './MobileMenu.jsx';
import { useAppPanel } from './useAppPanel.js';
import { useNav } from './useNav.js';

/**
 * Signed-in layout (Stage 18I): the two-row header with the top navigation, then the page, centred up to 1600px.
 * There is no sidebar; below 1024px the header's ☰ button opens the menu as a slide-in panel. Ctrl K opens the
 * command palette.
 */
export function AppShell() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const mainRef = useRef(null);
  const { pathname } = useLocation();
  const firstPage = useRef(true);
  const app = useAppPanel();
  const { canSwitchApp } = useNav();

  // The accent follows the workspace (Stage 18A): emerald for Tasks, indigo for HR; people without the switch use
  // the unified user panel and its cobalt accent (Stage 18G). index.css reads data-workspace.
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.workspace = canSwitchApp ? (app === 'hrms' ? 'hr' : 'tasks') : 'user';
    return () => delete root.dataset.workspace;
  }, [app, canSwitchApp]);

  // After moving to another page, put the keyboard focus at the start of the page content, so screen readers
  // read the new page and Tab continues there instead of in the menu (WCAG 2.4.3, 5D-2). Not on the first page.
  useEffect(() => {
    if (firstPage.current) {
      firstPage.current = false;
      return;
    }
    mainRef.current?.focus({ preventScroll: true });
  }, [pathname]);

  // Ctrl K (⌘ K on a Mac) opens the command palette — not while another dialog is open.
  useEffect(() => {
    const onKey = (event) => {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'k') {
        if (document.querySelector('dialog[open]')) return;
        event.preventDefault();
        setPaletteOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="relative min-h-screen">
      {/* Stage 18E: the drifting aurora behind every page (decorative; paused with reduced motion or Ctrl K). */}
      <div className="aurora" aria-hidden="true">
        <span className="aurora-blob" />
        <span className="aurora-blob" />
        <span className="aurora-blob" />
      </div>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-sm focus:border focus:border-line focus:bg-surface focus:px-4 focus:py-2"
      >
        Skip to content
      </a>

      <div className="relative z-[1] flex min-w-0 flex-1 flex-col">
        <Header onOpenPalette={() => setPaletteOpen(true)} onOpenMenu={() => setMenuOpen(true)} menuOpen={menuOpen} />
        <main
          id="main"
          ref={mainRef}
          tabIndex={-1}
          className="mx-auto w-full max-w-[1600px] flex-1 px-4 pt-6 pb-12 outline-none sm:px-6 xl:px-8"
        >
          {/* Pages are downloaded when first opened (D-87); the menu stays usable meanwhile. */}
          <Suspense fallback={<PageSkeleton />}>
            <Outlet />
          </Suspense>
        </main>
      </div>

      {menuOpen && <MobileSidebar onClose={() => setMenuOpen(false)} onOpenPalette={() => setPaletteOpen(true)} />}
      {paletteOpen && <CommandPalette onClose={() => setPaletteOpen(false)} />}
    </div>
  );
}
