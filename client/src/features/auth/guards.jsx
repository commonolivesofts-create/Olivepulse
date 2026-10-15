import { Navigate, Outlet, useLocation } from 'react-router';
import { ShieldOff, ServerCrash } from 'lucide-react';
import { FullPageSpinner } from '../../components/ui/Spinner.jsx';
import { ICON } from '../../components/ui/iconSizes.js';
import { Button } from '../../components/ui/Button.jsx';
import { useAuth } from './authContext.js';

/** Shows child routes only to signed-in users; others go to /login and come back afterwards. */
export function RequireAuth() {
  const { status, error, refresh } = useAuth();
  const location = useLocation();

  if (status === 'loading') return <FullPageSpinner label="Loading OlivePulse…" />;

  if (status === 'error') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 px-4 text-center">
        <ServerCrash size={ICON.hero} className="text-danger" aria-hidden="true" />
        <h1 className="text-lg font-semibold text-ink">OlivePulse cannot reach its server</h1>
        <p className="max-w-sm text-ink-muted">{error?.message} Check that the API is running, then try again.</p>
        <Button variant="secondary" onClick={refresh}>
          Try again
        </Button>
      </div>
    );
  }

  if (status === 'anonymous') {
    const next = `${location.pathname}${location.search}`;
    return <Navigate to={next === '/' ? '/login' : `/login?next=${encodeURIComponent(next)}`} replace />;
  }

  return <Outlet />;
}

/**
 * Shows child routes only to users with the permission. This is for convenience:
 * the API checks the same permission on every request.
 */
export function RequirePermission({ permission }) {
  const { hasPermission } = useAuth();
  if (hasPermission(permission)) return <Outlet />;

  return (
    <div className="flex flex-col items-center gap-2 py-16 text-center">
      <ShieldOff size={ICON.hero} className="text-ink-muted" aria-hidden="true" />
      <h1 className="text-lg font-semibold text-ink">You don't have access to this page</h1>
      <p className="text-ink-muted">Ask an administrator if you think you should.</p>
    </div>
  );
}
