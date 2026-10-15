import { useEffect, useRef, useState } from 'react';
import { Outlet } from 'react-router';
import { LogOut, Menu, X } from 'lucide-react';
import { useAuth } from '../../features/auth/authContext.js';
import { Brand } from './Brand.jsx';
import { SidebarNav } from './Sidebar.jsx';

/** Signed-in layout: fixed sidebar on large screens, slide-in drawer on small screens, top bar with user. */
export function AppShell() {
  const { me, logout } = useAuth();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const menuButtonRef = useRef(null);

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
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2"
      >
        Skip to content
      </a>

      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-screen flex-col overflow-y-auto border-r border-line bg-surface lg:flex">
        <div className="flex h-14 shrink-0 items-center border-b border-line px-4">
          <Brand />
        </div>
        <SidebarNav />
      </aside>

      {/* Mobile drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            aria-label="Close menu"
            className="absolute inset-0 bg-ink/30"
            onClick={() => setDrawerOpen(false)}
          />
          <aside
            id="mobile-nav"
            className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col overflow-y-auto border-r border-line bg-surface"
          >
            <div className="flex h-14 shrink-0 items-center justify-between border-b border-line px-4">
              <Brand />
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close menu"
                className="flex size-11 items-center justify-center rounded-md text-ink-muted hover:bg-surface-alt"
              >
                <X size={20} aria-hidden="true" />
              </button>
            </div>
            <SidebarNav onNavigate={() => setDrawerOpen(false)} />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-surface px-4">
          <button
            ref={menuButtonRef}
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open menu"
            aria-expanded={drawerOpen}
            aria-controls="mobile-nav"
            className="-ml-2 flex size-11 items-center justify-center rounded-md text-ink-muted hover:bg-surface-alt lg:hidden"
          >
            <Menu size={20} aria-hidden="true" />
          </button>
          <div className="lg:hidden">
            <Brand subtitle={false} />
          </div>

          <div className="ml-auto flex items-center gap-3">
            <div className="hidden text-right leading-tight sm:block">
              <p className="font-medium text-ink">{me.employee.displayName}</p>
              <p className="text-[12px] text-ink-muted">{me.role.name}</p>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              disabled={signingOut}
              className="inline-flex h-control items-center gap-2 rounded-md border border-line-strong px-3 font-medium text-ink hover:bg-surface-alt disabled:opacity-60 max-sm:h-11"
            >
              <LogOut size={16} aria-hidden="true" />
              <span className="max-sm:sr-only">Sign out</span>
            </button>
          </div>
        </header>

        <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
