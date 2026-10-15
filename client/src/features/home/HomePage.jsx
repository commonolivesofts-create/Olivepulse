import { Link } from 'react-router';
import { KeyRound, MonitorSmartphone } from 'lucide-react';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { DetailList, Panel } from '../../components/ui/Panel.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { formatDateTime } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import { fetchSessions } from '../profile/profileApi.js';
import { EmployeeWidgets } from './EmployeeWidgets.jsx';

const loadSessions = () => fetchSessions();

/**
 * Role-based home page. Shows only real data that exists at this stage (decision D-11):
 * widgets for employees, tasks and reports are added in the stages that build them.
 */
export function HomePage() {
  const { me, hasPermission } = useAuth();
  const { user, employee, role } = me;
  const canSeeSessions = hasPermission('sessions.view_own');
  // Admins and managers see real employee numbers; employees only see their own account (D-11).
  const showEmployees = hasPermission('employees.view') && role.dataScope !== 'SELF';

  return (
    <>
      <PageHeader title={`Welcome, ${employee.displayName}`} description={`${role.name} · ${employee.employeeCode}`} />

      <div className="grid gap-4 md:grid-cols-2">
        <Panel title="Your account">
          <DetailList
            items={[
              { label: 'Email', value: user.email },
              { label: 'Role', value: role.name },
              { label: 'Job title', value: employee.jobTitle || <span className="text-ink-muted">Not set</span> },
              {
                label: 'Manager',
                value: employee.manager?.displayName ?? <span className="text-ink-muted">No manager</span>,
              },
            ]}
          />
        </Panel>

        <Panel title="Security">
          <DetailList
            items={[
              { label: 'Last sign-in', value: formatDateTime(user.lastLoginAt) },
              { label: 'Password changed', value: formatDateTime(user.passwordChangedAt) },
              ...(canSeeSessions ? [{ label: 'Signed-in devices', value: <SessionCount /> }] : []),
            ]}
          />
          <div className="mt-4 flex flex-wrap gap-2">
            <Link
              to="/me/password"
              className="inline-flex h-control items-center gap-2 rounded-md border border-line-strong px-3 font-medium text-ink hover:bg-surface-alt"
            >
              <KeyRound size={16} aria-hidden="true" />
              Change password
            </Link>
            {canSeeSessions && (
              <Link
                to="/me/sessions"
                className="inline-flex h-control items-center gap-2 rounded-md border border-line-strong px-3 font-medium text-ink hover:bg-surface-alt"
              >
                <MonitorSmartphone size={16} aria-hidden="true" />
                Manage sessions
              </Link>
            )}
          </div>
        </Panel>

        {showEmployees && <EmployeeWidgets showCounts={role.dataScope === 'ALL'} />}
      </div>
    </>
  );
}

function SessionCount() {
  const { data, error, loading } = useApiData(loadSessions);
  if (loading) return <Spinner label="Loading…" />;
  if (error) return <span className="text-danger">Could not load</span>;
  return data.length === 1 ? '1 (this device)' : `${data.length} devices`;
}
