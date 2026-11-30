import { useCallback, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import {
  CalendarCheck,
  IdCard,
  KeyRound,
  LogOut,
  Mail,
  NotebookPen,
  Pencil,
  Power,
  Save,
  ShieldCheck,
  UserCog,
  Users,
} from 'lucide-react';
import { PersonList } from '../../components/ui/PersonList.jsx';
import { BackLink } from '../../components/ui/BackLink.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { LinkButton } from '../../components/ui/LinkButton.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { DetailList, Panel } from '../../components/ui/Panel.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { countLabel, formatDate, formatDateTime } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import { ChangeManagerDialog, ChangeRoleDialog, StatusDialog } from './EmployeeDialogs.jsx';
import { TextButton } from '../../components/ui/TextButton.jsx';
import { EmployeeHistory } from '../audit/EmployeeHistory.jsx';
import { revokeEmployeeSessions } from '../admin/adminApi.js';
import { Avatar } from '../../components/ui/Avatar.jsx';
import { EmployeeStatusBadge, RoleBadge } from './EmployeeBadges.jsx';
import { ReportingPolicyField } from './ReportingPolicyField.jsx';
import { EmployeeMfa } from './EmployeeMfa.jsx';
import { EmployeeHrProfile } from '../org/EmployeeHrProfile.jsx';
import { EmployeeDocuments } from '../org/EmployeeDocuments.jsx';
import { effectiveText } from './reportingPolicy.js';
import { fetchEmployee, resendInvite, setReportsPolicy } from './employeesApi.js';
import { EmployeeHrmsPanel } from '../hrms/EmployeeHrmsPanel.jsx';

const ACCOUNT_LABELS = {
  INVITED: 'Invited — has not activated yet',
  ACTIVE: 'Active',
  DISABLED: 'Disabled — cannot sign in',
};

/** Remounts the page for each employee, so messages and form values never carry over between people. */
export function EmployeeDetailPage() {
  const { id } = useParams();
  return <EmployeeDetail key={id} id={id} />;
}

function EmployeeDetail({ id }) {
  const location = useLocation();
  const { me, hasPermission } = useAuth();
  const load = useCallback((signal) => fetchEmployee(id, signal), [id]);
  const { data: employee, error, loading, setData, reload } = useApiData(load);
  const [flash, setFlash] = useState(location.state?.flash ?? null);
  const [dialog, setDialog] = useState(null);
  const [resending, setResending] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  useDocumentTitle(employee?.displayName ?? 'Employee');

  if (loading && !employee) return <Spinner />;
  if (error) {
    return (
      <>
        <BackToList />
        {/* A page heading also when the record cannot be shown (WCAG 2.4.6, 5D-2). */}
        <PageHeader title={error.status === 404 ? 'Employee not found' : 'Could not load the employee'} />
        <Alert tone="error">
          {error.status === 404 ? 'This person does not exist or is outside the people you can see.' : error.message}
        </Alert>
      </>
    );
  }

  const onSaved = (data, message) => {
    setData(data);
    setDialog(null);
    setFlash({ tone: 'success', message });
  };

  const handleResend = async () => {
    setResending(true);
    try {
      const { data, message } = await resendInvite(employee.id);
      setFlash({ tone: data.sent ? 'success' : 'warning', message });
    } catch (err) {
      setFlash({ tone: 'error', message: err.message });
    } finally {
      setResending(false);
    }
  };

  const handleSignOutEverywhere = async () => {
    setSigningOut(true);
    try {
      const { message } = await revokeEmployeeSessions(employee.id);
      setFlash({ tone: 'success', message });
    } catch (err) {
      setFlash({ tone: 'error', message: err.message });
    } finally {
      setSigningOut(false);
    }
  };

  const isSelf = Number(employee.id) === Number(me.employee.id);
  const canChangeRole = hasPermission('users.change_role') && !isSelf;
  const canSignOut = hasPermission('sessions.manage') && !isSelf && employee.account?.status === 'ACTIVE';

  const canResend =
    hasPermission('employees.resend_invite') && employee.status === 'ACTIVE' && employee.accountStatus === 'INVITED';

  return (
    <>
      <BackToList />
      <PageHeader
        title={employee.displayName}
        description={[employee.employeeCode, employee.jobTitle].filter(Boolean).join(' · ')}
        actions={
          <>
            {hasPermission('daily_reports.view_compliance') && !isSelf && employee.status === 'ACTIVE' && (
              <LinkButton to={`/daily-updates/people/${employee.id}`} icon={NotebookPen}>
                Daily updates
              </LinkButton>
            )}
            {hasPermission('employees.update') && (
              <LinkButton to={`/employees/${employee.id}/edit`} icon={Pencil}>
                Edit
              </LinkButton>
            )}
            {hasPermission('employees.change_status') && (
              <Button
                variant={employee.status === 'ACTIVE' ? 'danger' : 'secondary'}
                icon={Power}
                onClick={() => setDialog('status')}
              >
                {employee.status === 'ACTIVE' ? 'Deactivate' : 'Reactivate'}
              </Button>
            )}
          </>
        }
      />

      {/* Grove (Stage 16E): who this is at a glance — the same facts as the Details panel, in one line. */}
      <section
        aria-label="At a glance"
        className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-3 rounded-xl border border-line bg-surface px-4 py-3"
      >
        <span className="flex items-center gap-3">
          <Avatar name={employee.displayName} size="lg" muted={employee.status === 'INACTIVE'} />
          <span className="flex flex-wrap gap-1.5">
            <EmployeeStatusBadge status={employee.status} accountStatus={employee.accountStatus} />
            <RoleBadge role={employee.role} />
          </span>
        </span>
        <dl className="flex flex-wrap gap-x-6 gap-y-2 text-small">
          <div>
            <dt className="text-overline font-bold tracking-wider text-ink-muted uppercase">Manager</dt>
            <dd className="text-ink">{employee.manager?.displayName ?? '—'}</dd>
          </div>
          <div>
            <dt className="text-overline font-bold tracking-wider text-ink-muted uppercase">Joined</dt>
            <dd className="font-mono text-ink">{formatDate(employee.hiredOn)}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-overline font-bold tracking-wider text-ink-muted uppercase">Email</dt>
            <dd className="truncate text-ink">{employee.email}</dd>
          </div>
        </dl>
      </section>

      {flash && (
        <Alert tone={flash.tone} className="mb-4">
          {flash.message}
        </Alert>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Panel title="Details" icon={IdCard}>
          <DetailList
            items={[
              {
                label: 'Status',
                value: <EmployeeStatusBadge status={employee.status} accountStatus={employee.accountStatus} />,
              },
              { label: 'Email', value: employee.email },
              {
                label: 'Role',
                value: (
                  <span className="flex flex-wrap items-center gap-2">
                    <RoleBadge role={employee.role} />
                    {canChangeRole && (
                      <TextButton icon={ShieldCheck} onClick={() => setDialog('role')} label="Change role">
                        Change
                      </TextButton>
                    )}
                  </span>
                ),
              },
              { label: 'Phone', value: employee.phone || <Muted>Not set</Muted> },
              { label: 'Joined', value: formatDate(employee.hiredOn) },
              {
                label: 'Manager',
                value: (
                  <span className="flex flex-wrap items-center gap-2">
                    {employee.manager ? (
                      <Link to={`/employees/${employee.manager.id}`} className="text-primary hover:underline">
                        {employee.manager.displayName}
                      </Link>
                    ) : (
                      <Muted>No manager</Muted>
                    )}
                    {employee.manager?.status === 'INACTIVE' && <Muted>(inactive)</Muted>}
                    {hasPermission('employees.change_manager') && employee.status === 'ACTIVE' && (
                      <TextButton icon={UserCog} onClick={() => setDialog('manager')} label="Change manager">
                        Change
                      </TextButton>
                    )}
                  </span>
                ),
              },
            ]}
          />
        </Panel>

        <Panel title="Account" icon={KeyRound}>
          <DetailList
            items={[
              { label: 'Sign-in', value: ACCOUNT_LABELS[employee.account?.status] ?? '—' },
              { label: 'Last sign-in', value: formatDateTime(employee.account?.lastLoginAt) },
              { label: 'Activated', value: formatDateTime(employee.account?.emailVerifiedAt) },
            ]}
          />
          {(canResend || canSignOut) && (
            <div className="mt-4 flex flex-wrap gap-2">
              {canResend && (
                <Button variant="secondary" icon={Mail} loading={resending} onClick={handleResend}>
                  Resend invitation
                </Button>
              )}
              {canSignOut && (
                <Button variant="secondary" icon={LogOut} loading={signingOut} onClick={handleSignOutEverywhere}>
                  Sign out everywhere
                </Button>
              )}
            </div>
          )}
          {hasPermission('users.reset_mfa') && employee.account && (
            <EmployeeMfa
              employee={employee}
              isSelf={isSelf}
              onMessage={(message) => setFlash({ tone: 'success', message })}
            />
          )}
        </Panel>

        <ReportingPanel
          employee={employee}
          canEdit={hasPermission('employees.set_report_policy')}
          onSaved={(requirement, message) => {
            setData({ ...employee, dailyRequirementOverride: requirement.override, reportingRequirement: requirement });
            setFlash({ tone: 'success', message });
          }}
        />

        <Panel
          title="Direct reports"
          description={countLabel(employee.directReports.length, 'person', 'people')}
          icon={Users}
        >
          {employee.directReports.length === 0 ? (
            <Muted>Nobody reports to {employee.firstName}.</Muted>
          ) : (
            <PersonList
              people={employee.directReports.map((report) => ({
                id: report.id,
                name: report.displayName,
                to: `/employees/${report.id}`,
                inactive: report.status === 'INACTIVE',
                detail: report.status === 'INACTIVE' ? 'Inactive' : report.jobTitle || report.employeeCode,
              }))}
            />
          )}
        </Panel>

        {(hasPermission('module_access.manage') || hasPermission('entities.manage')) && (
          <EmployeeHrmsPanel employee={employee} className="lg:col-span-2" />
        )}

        {hasPermission('employee_hr.view') && <EmployeeHrProfile employeeId={employee.id} className="lg:col-span-2" />}
        {hasPermission('employee_documents.view') && (
          <EmployeeDocuments employeeId={employee.id} className="lg:col-span-2" />
        )}

        {hasPermission('audit.view') && <EmployeeHistory employeeId={employee.id} className="lg:col-span-2" />}
      </div>

      {dialog === 'role' && (
        <ChangeRoleDialog
          employee={employee}
          open
          onClose={() => setDialog(null)}
          onSaved={(message) => {
            setDialog(null);
            setFlash({ tone: 'success', message });
            reload();
          }}
        />
      )}
      {dialog === 'manager' && (
        <ChangeManagerDialog employee={employee} open onClose={() => setDialog(null)} onSaved={onSaved} />
      )}
      {dialog === 'status' && (
        <StatusDialog employee={employee} open onClose={() => setDialog(null)} onSaved={onSaved} />
      )}
    </>
  );
}

function ReportingPanel({ employee, canEdit, onSaved }) {
  const requirement = employee.reportingRequirement;
  const [value, setValue] = useState(employee.dailyRequirementOverride);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const { data, message } = await setReportsPolicy(employee.id, value);
      onSaved(data, message);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Panel
      title="Daily reporting"
      icon={CalendarCheck}
      description="Whether this person must submit a daily work report."
    >
      {canEdit ? (
        <div className="flex flex-col gap-3">
          <ReportingPolicyField
            value={value}
            onChange={setValue}
            companyDefault={requirement.companyDefault}
            error={error ?? undefined}
          />
          <div>
            <Button
              variant="secondary"
              icon={Save}
              onClick={save}
              loading={saving}
              disabled={value === employee.dailyRequirementOverride}
            >
              Save requirement
            </Button>
          </div>
        </div>
      ) : (
        <p>{effectiveText(requirement.override, requirement.companyDefault)}</p>
      )}
    </Panel>
  );
}

function BackToList() {
  return <BackLink to="/employees">Employees</BackLink>;
}

function Muted({ children }) {
  return <span className="text-ink-muted">{children}</span>;
}
