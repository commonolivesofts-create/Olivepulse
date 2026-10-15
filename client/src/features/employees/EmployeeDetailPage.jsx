import { useCallback, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { ArrowLeft, Mail, Pencil, Power, Save, UserCog } from 'lucide-react';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { LinkButton } from '../../components/ui/LinkButton.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { DetailList, Panel } from '../../components/ui/Panel.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDate, formatDateTime } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import { ChangeManagerDialog, StatusDialog } from './EmployeeDialogs.jsx';
import { EmployeeStatusBadge, RoleBadge } from './EmployeeBadges.jsx';
import { ReportingPolicyField } from './ReportingPolicyField.jsx';
import { effectiveText } from './reportingPolicy.js';
import { fetchEmployee, resendInvite, setReportsPolicy } from './employeesApi.js';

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
  const { hasPermission } = useAuth();
  const load = useCallback((signal) => fetchEmployee(id, signal), [id]);
  const { data: employee, error, loading, setData } = useApiData(load);
  const [flash, setFlash] = useState(location.state?.flash ?? null);
  const [dialog, setDialog] = useState(null);
  const [resending, setResending] = useState(false);
  useDocumentTitle(employee?.displayName ?? 'Employee');

  if (loading && !employee) return <Spinner />;
  if (error) {
    return (
      <>
        <BackToList />
        <Alert tone="error" title={error.status === 404 ? 'Employee not found' : 'Could not load the employee'}>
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

      {flash && (
        <Alert tone={flash.tone} className="mb-4">
          {flash.message}
        </Alert>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Details">
          <DetailList
            items={[
              {
                label: 'Status',
                value: <EmployeeStatusBadge status={employee.status} accountStatus={employee.accountStatus} />,
              },
              { label: 'Email', value: employee.email },
              { label: 'Role', value: <RoleBadge role={employee.role} /> },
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
                      <button
                        type="button"
                        onClick={() => setDialog('manager')}
                        className="inline-flex items-center gap-1 text-[13px] font-medium text-primary hover:underline"
                      >
                        <UserCog size={14} aria-hidden="true" />
                        Change
                      </button>
                    )}
                  </span>
                ),
              },
            ]}
          />
        </Panel>

        <Panel title="Account">
          <DetailList
            items={[
              { label: 'Sign-in', value: ACCOUNT_LABELS[employee.account?.status] ?? '—' },
              { label: 'Last sign-in', value: formatDateTime(employee.account?.lastLoginAt) },
              { label: 'Activated', value: formatDateTime(employee.account?.emailVerifiedAt) },
            ]}
          />
          {canResend && (
            <Button variant="secondary" icon={Mail} loading={resending} onClick={handleResend} className="mt-4">
              Resend invitation
            </Button>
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

        <Panel title="Direct reports" description={`${employee.directReports.length} people`}>
          {employee.directReports.length === 0 ? (
            <Muted>Nobody reports to {employee.firstName}.</Muted>
          ) : (
            <ul className="divide-y divide-line">
              {employee.directReports.map((report) => (
                <li key={report.id} className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                  <Link
                    to={`/employees/${report.id}`}
                    className="font-medium text-ink hover:text-primary hover:underline"
                  >
                    {report.displayName}
                  </Link>
                  <span className="text-[13px] text-ink-muted">
                    {report.status === 'INACTIVE' ? 'Inactive' : report.jobTitle || report.employeeCode}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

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
    <Panel title="Daily reporting" description="Whether this person must submit a daily work report.">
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
  return (
    <Link
      to="/employees"
      className="mb-3 inline-flex items-center gap-1.5 text-[13px] font-medium text-ink-muted hover:text-primary"
    >
      <ArrowLeft size={14} aria-hidden="true" />
      Employees
    </Link>
  );
}

function Muted({ children }) {
  return <span className="text-ink-muted">{children}</span>;
}
