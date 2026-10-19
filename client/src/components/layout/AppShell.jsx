import { Suspense, useEffect, useRef, useState } from 'react';
import { Outlet, useLocation } from 'react-router';
import { LogOut, Menu, X } from 'lucide-react';
import { useAuth } from '../../features/auth/authContext.js';
import { Avatar } from '../ui/Avatar.jsx';
import { Button } from '../ui/Button.jsx';
import { ICON } from '../ui/iconSizes.js';
import { Spinner } from '../ui/Spinner.jsx';
import { Brand } from './Brand.jsx';
import { SidebarNav } from './Sidebar.jsx';
import { NotificationBell } from './NotificationBell.jsx';
import { ThemeToggle } from './ThemeToggle.jsx';

/**
 * Signed-in layout: deep-ink sidebar on large screens, slide-in drawer on small screens,
 * and a top bar on the sand background with the signed-in person.
 */
export function AppShell() {
  const { me, logout, hasPermission } = useAuth();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const menuButtonRef = useRef(null);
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

  // Close the drawer with Escape and return focus to the menu button.
  useEffect(() => {
    if (!drawerOpen) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape') {
        setDrawerOpen(false);
        menuButtonRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  const handleSignOut = async () => {
    setSigningOut(true);
    await logout();
  };

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[15rem_1fr]">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2"
      >
        Skip to content
      </a>

      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-screen flex-col overflow-y-auto bg-side lg:flex">
        <div className="flex h-14 shrink-0 items-center border-b border-side-line px-4">
          <Brand onDark />
        </div>
        <SidebarNav />
      </aside>

      {/* Mobile drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            aria-label="Close menu"
            className="absolute inset-0 bg-side/45"
            onClick={() => setDrawerOpen(false)}
          />
          <aside
            id="mobile-nav"
            className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col overflow-y-auto bg-side"
          >
            <div className="flex h-14 shrink-0 items-center justify-between border-b border-side-line px-4">
              <Brand onDark />
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close menu"
                className="flex size-touch items-center justify-center rounded-lg text-side-text hover:bg-side-active focus-visible:outline-side-accent"
              >
                <X size={ICON.feature} aria-hidden="true" />
              </button>
            </div>
            <SidebarNav onNavigate={() => setDrawerOpen(false)} />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-app/95 px-4 backdrop-blur-sm sm:px-6">
          <button
            ref={menuButtonRef}
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open menu"
            aria-expanded={drawerOpen}
            aria-controls="mobile-nav"
            className="-ml-2 flex size-touch items-center justify-center rounded-lg text-ink-muted hover:bg-surface-alt hover:text-ink lg:hidden"
          >
            <Menu size={ICON.feature} aria-hidden="true" />
          </button>
          <div className="lg:hidden">
            <Brand subtitle={false} />
          </div>

          <div className="ml-auto flex items-center gap-3">
            <ThemeToggle />
            {hasPermission('notifications.view_own') && <NotificationBell />}
            <div className="hidden items-center gap-2.5 sm:flex">
              <Avatar name={me.employee.displayName} size="md" />
              <div className="leading-tight">
                <p className="font-medium text-ink">{me.employee.displayName}</p>
                <p className="text-caption text-ink-muted">{me.role.name}</p>
              </div>
            </div>
            <Button variant="secondary" icon={LogOut} loading={signingOut} onClick={handleSignOut}>
              <span className="max-sm:sr-only">Sign out</span>
            </Button>
          </div>
        </header>

        <main
          id="main"
          ref={mainRef}
          tabIndex={-1}
          className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 outline-none sm:px-6 sm:py-8"
        >
          {/* Pages are downloaded when first opened (D-87); the menu stays usable meanwhile. */}
          <Suspense fallback={<Spinner />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </div>
  );
}
