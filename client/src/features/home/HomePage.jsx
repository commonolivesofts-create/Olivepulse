import { KeyRound, MonitorSmartphone, ShieldCheck, UserRound } from 'lucide-react';
import { LinkButton } from '../../components/ui/LinkButton.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { DetailList, Panel } from '../../components/ui/Panel.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { formatDateTime } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import { fetchSessions } from '../profile/profileApi.js';
import { EmployeeWidgets } from './EmployeeWidgets.jsx';
import { TaskWidgets } from './TaskWidgets.jsx';
import { DailyUpdateWidget } from './DailyUpdateWidget.jsx';
import { TeamDailyWidget } from './TeamDailyWidget.jsx';
import { DashboardWidgets, HealthWidget } from './DashboardWidgets.jsx';

const loadSessions = () => fetchSessions();

/**
 * Role-based home page (spec 6.1, D-86). Real data only (D-11): today's update, team daily updates and system
 * health first, then the report-based blocks (this week, trends, teams, work by status, projects) whose
 * numbers equal the reports they link to, then tasks, employees and the account.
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

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {hasPermission('daily_reports.submit_own') && <DailyUpdateWidget />}
        {hasPermission('daily_reports.view_compliance') && <TeamDailyWidget />}
        {hasPermission('system.view_status') && <HealthWidget />}
        {hasPermission('reports.view') && <DashboardWidgets />}
        {hasPermission('tasks.view') && <TaskWidgets />}

        <Panel title="Your account" icon={UserRound}>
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

        <Panel title="Security" icon={ShieldCheck}>
          <DetailList
            items={[
              { label: 'Last sign-in', value: formatDateTime(user.lastLoginAt) },
              { label: 'Password changed', value: formatDateTime(user.passwordChangedAt) },
              ...(canSeeSessions ? [{ label: 'Signed-in devices', value: <SessionCount /> }] : []),
            ]}
          />
          <div className="mt-4 flex flex-wrap gap-2">
            <LinkButton to="/me/password" icon={KeyRound}>
              Change password
            </LinkButton>
            {canSeeSessions && (
              <LinkButton to="/me/sessions" icon={MonitorSmartphone}>
                Manage sessions
              </LinkButton>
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
  if (error) return <span className="text-danger-text">Could not load</span>;
  return data.length === 1 ? '1 (this device)' : `${data.length} devices`;
}
