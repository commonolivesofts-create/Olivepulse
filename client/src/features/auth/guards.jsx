import { Navigate, Outlet, useLocation } from 'react-router';
import { RotateCw, ServerCrash, ShieldOff } from '../../components/ui/symbols.jsx';
import { FullPageSpinner } from '../../components/ui/Spinner.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { StatusMessage } from '../../components/ui/StatusMessage.jsx';
import { useAuth } from './authContext.js';

/** Shows child routes only to signed-in users; others go to /login and come back afterwards. */
export function RequireAuth() {
  const { status, error, refresh } = useAuth();
  const location = useLocation();

  if (status === 'loading') return <FullPageSpinner label="Loading OlivePulse…" />;

  if (status === 'error') {
    return (
      <StatusMessage
        as="main"
        fullPage
        icon={ServerCrash}
        title="OlivePulse cannot reach its server"
        action={
          <Button variant="secondary" icon={RotateCw} onClick={refresh}>
            Try again
          </Button>
        }
      >
        {error?.message} Check that the API is running, then try again.
      </StatusMessage>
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
    <StatusMessage icon={ShieldOff} title="You don't have access to this page">
      Ask an administrator if you think you should.
    </StatusMessage>
  );
}
