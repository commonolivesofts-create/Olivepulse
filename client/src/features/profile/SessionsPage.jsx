import { useState } from 'react';
import { LogOut, MonitorSmartphone } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { ICON } from '../../components/ui/iconSizes.js';
import { useApiData } from '../../hooks/useApiData.js';
import { formatDateTime } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import { fetchSessions, revokeOtherSessions, revokeSession } from './profileApi.js';

const loadSessions = () => fetchSessions();

export function SessionsPage() {
  const { logout } = useAuth();
  const { data: sessions, error, loading, reload } = useApiData(loadSessions);
  const [busyId, setBusyId] = useState(null);
  const [result, setResult] = useState(null);

  const others = sessions?.filter((s) => !s.current) ?? [];

  const signOutOne = async (session) => {
    setBusyId(session.id);
    setResult(null);
    try {
      await revokeSession(session.id);
      if (session.current) {
        await logout();
        return;
      }
      setResult({ tone: 'success', message: `${session.deviceLabel} was signed out.` });
      reload();
    } catch (err) {
      setResult({ tone: 'error', message: err.message });
    } finally {
      setBusyId(null);
    }
  };

  const signOutOthers = async () => {
    setBusyId('others');
    setResult(null);
    try {
      const { data } = await revokeOtherSessions();
      setResult({
        tone: 'success',
        message: `${data.revoked} other device${data.revoked === 1 ? '' : 's'} signed out.`,
      });
      reload();
    } catch (err) {
      setResult({ tone: 'error', message: err.message });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <PageHeader
        title="My sessions"
        description="Devices where you are signed in. Sign out any you don't recognise."
        actions={
          others.length > 0 && (
            <Button variant="secondary" icon={LogOut} loading={busyId === 'others'} onClick={signOutOthers}>
              Sign out other devices
            </Button>
          )
        }
      />
      {result && (
        <Alert tone={result.tone} className="mb-4">
          {result.message}
        </Alert>
      )}
      {loading && !sessions && <Spinner />}
      {error && <Alert tone="error">{error.message}</Alert>}
      {sessions && (
        <Panel bodyClassName="">
          <ul className="divide-y divide-line">
            {sessions.map((session) => (
              <li key={session.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-alt text-ink-muted">
                  <MonitorSmartphone size={ICON.nav} aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 font-medium text-ink">
                    {session.deviceLabel}
                    {session.current && <Badge tone="primary">This device</Badge>}
                  </p>
                  <p className="text-small text-ink-muted">
                    Signed in {formatDateTime(session.createdAt)} · Last active {formatDateTime(session.lastSeenAt)}
                  </p>
                </div>
                <Button
                  variant={session.current ? 'secondary' : 'danger'}
                  icon={LogOut}
                  loading={busyId === session.id}
                  onClick={() => signOutOne(session)}
                >
                  Sign out
                </Button>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}
