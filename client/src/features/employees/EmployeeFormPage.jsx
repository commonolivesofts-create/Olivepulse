import { useCallback, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ArrowLeft, Save, UserPlus } from 'lucide-react';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { SelectField } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { useAuth } from '../auth/authContext.js';
import { ManagerSelect } from './ManagerSelect.jsx';
import { ReportingPolicyField } from './ReportingPolicyField.jsx';
import { createEmployee, fetchEmployee, fetchFormOptions, updateEmployee } from './employeesApi.js';

const loadFormOptions = (signal) => fetchFormOptions(signal);

/** New employee: profile, login email, manager, role and daily-report requirement (EMP-001). */
export function NewEmployeePage() {
  useDocumentTitle('New employee');
  const { data: options, error, loading } = useApiData(loadFormOptions);

  return (
    <>
      <BackLink to="/employees">Employees</BackLink>
      <PageHeader
        title="New employee"
        description="An invitation email lets them choose their own password. No password is ever sent."
      />
      {loading && <Spinner />}
      {error && <Alert tone="error">{error.message}</Alert>}
      {options && (
        <EmployeeForm
          mode="create"
          initial={{
            employeeCode: options.nextEmployeeCode,
            firstName: '',
            lastName: '',
            displayName: '',
            email: '',
            phone: '',
            jobTitle: '',
            hiredOn: '',
            managerEmployeeId: '',
            roleCode: 'EMPLOYEE',
            dailyRequirementOverride: 'INHERIT',
          }}
          roles={options.roles}
          companyDefault={options.companyDailyReportingDefault}
        />
      )}
    </>
  );
}

/** Edit profile fields of an existing employee (EMP-003). Manager, status and policy are changed on the detail page. */
export function EditEmployeePage() {
  const { id } = useParams();
  const load = useCallback((signal) => fetchEmployee(id, signal), [id]);
  const { data: employee, error, loading } = useApiData(load);
  useDocumentTitle(employee ? `Edit ${employee.displayName}` : 'Edit employee');

  return (
    <>
      <BackLink to={`/employees/${id}`}>{employee?.displayName ?? 'Employee'}</BackLink>
      <PageHeader
        title="Edit employee"
        description="Change profile details. Manager and status are on the employee page."
      />
      {loading && !employee && <Spinner />}
      {error && <Alert tone="error">{error.message}</Alert>}
      {employee && (
        <EmployeeForm
          mode="edit"
          employee={employee}
          initial={{
            employeeCode: employee.employeeCode,
            firstName: employee.firstName,
            lastName: employee.lastName,
            displayName: employee.displayName,
            email: employee.email,
            phone: employee.phone ?? '',
            jobTitle: employee.jobTitle ?? '',
            hiredOn: employee.hiredOn ?? '',
          }}
        />
      )}
    </>
  );
}

function BackLink({ to, children }) {
  return (
    <Link
      to={to}
      className="mb-3 inline-flex items-center gap-1.5 text-[13px] font-medium text-ink-muted hover:text-primary"
    >
      <ArrowLeft size={14} aria-hidden="true" />
      {children}
    </Link>
  );
}

function validate(values, mode) {
  const errors = {};
  if (!values.firstName.trim()) errors.firstName = 'Enter the first name.';
  if (!values.lastName.trim()) errors.lastName = 'Enter the last name.';
  if (!values.email.trim()) errors.email = 'Enter the work email address.';
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) errors.email = 'Enter a valid email address.';
  if (!values.employeeCode.trim()) errors.employeeCode = 'Enter an employee code.';
  if (mode === 'create' && !values.managerEmployeeId && values.roleCode !== 'ADMIN') {
    errors.managerEmployeeId = 'Choose who this person reports to.';
  }
  return errors;
}

/**
 * Shared create/edit form.
 * @param {{ mode: 'create'|'edit', initial: object, employee?: object, roles?: object[], companyDefault?: boolean }} props
 */
export function EmployeeForm({ mode, initial, employee, roles = [], companyDefault = true }) {
  const navigate = useNavigate();
  const { me } = useAuth();
  const isAdmin = me.role.code === 'ADMIN';
  const [values, setValues] = useState(initial);
  const [displayNameTouched, setDisplayNameTouched] = useState(mode === 'edit');
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);

  const canEditCode = mode === 'create' || isAdmin;
  const canEditEmail = mode === 'create' || (isAdmin && employee?.accountStatus === 'INVITED');

  const set = (field) => (event) => {
    const value = event.target.value;
    setValues((prev) => {
      const next = { ...prev, [field]: value };
      if (!displayNameTouched && (field === 'firstName' || field === 'lastName')) {
        next.displayName = `${next.firstName} ${next.lastName}`.trim();
      }
      return next;
    });
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setFormError(null);
    const errors = validate(values, mode);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSaving(true);
    try {
      if (mode === 'create') {
        const { data, message } = await createEmployee({
          ...values,
          managerEmployeeId: values.managerEmployeeId ? Number(values.managerEmployeeId) : null,
        });
        navigate(`/employees/${data.id}`, {
          state: { flash: { tone: data.invitation.sent ? 'success' : 'warning', message } },
        });
      } else {
        // Send only what changed; fields the user may not edit are never sent.
        const changes = {};
        for (const [field, value] of Object.entries(values)) {
          if (value !== initial[field]) changes[field] = value;
        }
        if (!canEditCode) delete changes.employeeCode;
        if (!canEditEmail) delete changes.email;
        if (Object.keys(changes).length > 0) await updateEmployee(employee.id, changes);
        navigate(`/employees/${employee.id}`, { state: { flash: { tone: 'success', message: 'Employee saved.' } } });
      }
    } catch (error) {
      if (error.details) setFieldErrors(error.fieldErrors);
      setFormError(error.message);
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="flex max-w-3xl flex-col gap-4">
      {formError && <Alert tone="error">{formError}</Alert>}

      <Panel title="Person">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="First name"
            value={values.firstName}
            onChange={set('firstName')}
            error={fieldErrors.firstName}
            maxLength={100}
            autoFocus={mode === 'create'}
          />
          <TextField
            label="Last name"
            value={values.lastName}
            onChange={set('lastName')}
            error={fieldErrors.lastName}
            maxLength={100}
          />
          <TextField
            label="Display name"
            value={values.displayName}
            onChange={(e) => {
              setDisplayNameTouched(true);
              set('displayName')(e);
            }}
            error={fieldErrors.displayName}
            hint="How the name appears to colleagues."
            maxLength={150}
          />
          <TextField
            label="Employee code"
            value={values.employeeCode}
            onChange={set('employeeCode')}
            error={fieldErrors.employeeCode}
            hint={mode === 'create' ? 'Suggested automatically; change it to match existing company codes.' : undefined}
            disabled={!canEditCode}
            maxLength={30}
          />
          <TextField
            label="Job title (optional)"
            value={values.jobTitle}
            onChange={set('jobTitle')}
            error={fieldErrors.jobTitle}
            maxLength={150}
          />
          <TextField
            label="Joining date (optional)"
            type="date"
            value={values.hiredOn}
            onChange={set('hiredOn')}
            error={fieldErrors.hiredOn}
          />
          <TextField
            label="Phone (optional)"
            type="tel"
            value={values.phone}
            onChange={set('phone')}
            error={fieldErrors.phone}
            maxLength={30}
          />
        </div>
      </Panel>

      <Panel title="Sign-in">
        <TextField
          label="Work email"
          type="email"
          value={values.email}
          onChange={set('email')}
          error={fieldErrors.email}
          disabled={!canEditEmail}
          hint={
            mode === 'create'
              ? 'The invitation is sent here. It is also their sign-in name.'
              : canEditEmail
                ? 'Can be corrected until the account is activated. Resend the invitation afterwards.'
                : 'Cannot be changed after the account is activated.'
          }
          maxLength={254}
        />
      </Panel>

      {mode === 'create' && (
        <Panel title="Role and reporting">
          <div className="flex flex-col gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                label="Role"
                value={values.roleCode}
                onChange={set('roleCode')}
                options={roles.map((role) => ({ value: role.code, label: role.name }))}
                error={fieldErrors.roleCode}
                hint="Decides what they can do and whose records they can see."
              />
              <ManagerSelect
                value={values.managerEmployeeId}
                onChange={(value) => setValues((prev) => ({ ...prev, managerEmployeeId: value }))}
                allowNone={isAdmin}
                error={fieldErrors.managerEmployeeId}
              />
            </div>
            <ReportingPolicyField
              value={values.dailyRequirementOverride}
              onChange={(value) => setValues((prev) => ({ ...prev, dailyRequirementOverride: value }))}
              companyDefault={companyDefault}
              error={fieldErrors.dailyRequirementOverride}
            />
          </div>
        </Panel>
      )}

      <div className="flex gap-2">
        <Button type="submit" icon={mode === 'create' ? UserPlus : Save} loading={saving}>
          {mode === 'create' ? 'Create and send invitation' : 'Save changes'}
        </Button>
        <Button variant="secondary" onClick={() => navigate(-1)} disabled={saving}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
