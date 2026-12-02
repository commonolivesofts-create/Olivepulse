import { Suspense, useEffect, useRef, useState } from 'react';
import { Outlet, useLocation } from 'react-router';
import { PageSkeleton } from '../ui/Spinner.jsx';
import { CommandPalette } from './CommandPalette.jsx';
import { Header } from './Header.jsx';
import { MobileSidebar } from './MobileMenu.jsx';

/**
 * Signed-in layout (Stage 19): the two-row frosted header with the top navigation, then the page across the full
 * width of the window. Below 1024px the header's ☰ button opens the menu as a pastel slide-in panel.
 * Ctrl K opens the command palette. Colours come from the person's theme (lib/themes.js) or the company colour.
 */
export function AppShell() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const mainRef = useRef(null);
  const { pathname } = useLocation();
  const firstPage = useRef(true);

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
      {/* Stage 19: a still, soft pastel wash behind every page (decorative). */}
      <div className="aurora" aria-hidden="true" />
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-sm focus:border focus:border-line focus:bg-surface focus:px-4 focus:py-2"
      >
        Skip to content
      </a>

      <div className="relative z-[1] flex w-full flex-col gap-5 pt-0 lg:gap-6 lg:px-4 lg:pt-3">
        <Header onOpenPalette={() => setPaletteOpen(true)} onOpenMenu={() => setMenuOpen(true)} menuOpen={menuOpen} />
        {/* Stage 19: the content uses the full width of the window (product owner, 1 Dec 2026). */}
        <main id="main" ref={mainRef} tabIndex={-1} className="w-full flex-1 px-4 pb-12 outline-none lg:px-0">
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
