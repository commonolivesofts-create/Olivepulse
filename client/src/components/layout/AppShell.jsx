import { Suspense, useEffect, useRef, useState } from 'react';
import { Outlet, useLocation } from 'react-router';
import { Spinner } from '../ui/Spinner.jsx';
import { CommandPalette } from './CommandPalette.jsx';
import { Header } from './Header.jsx';
import { MobileMenu } from './MobileMenu.jsx';

/**
 * Signed-in layout (Stage 17B): the navy header and the page, using the full width. The menu is hidden until the
 * header's ☰ button opens it (MobileMenu, a slide-in panel on every screen size). Ctrl K opens the command palette.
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
    <div className="min-h-screen">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-full focus:border focus:border-line focus:bg-surface focus:px-4 focus:py-2"
      >
        Skip to content
      </a>

      <Header onOpenPalette={() => setPaletteOpen(true)} onOpenMenu={() => setMenuOpen(true)} menuOpen={menuOpen} />
      <main
        id="main"
        ref={mainRef}
        tabIndex={-1}
        className="w-full px-4 pt-6 pb-10 outline-none sm:px-6 sm:pt-8 lg:px-8 2xl:px-12"
      >
        {/* Pages are downloaded when first opened (D-87); the menu stays usable meanwhile. */}
        <Suspense fallback={<Spinner className="justify-center py-16" />}>
          <Outlet />
        </Suspense>
      </main>

      {menuOpen && <MobileMenu onClose={() => setMenuOpen(false)} />}
      {paletteOpen && <CommandPalette onClose={() => setPaletteOpen(false)} />}
    </div>
  );
}
