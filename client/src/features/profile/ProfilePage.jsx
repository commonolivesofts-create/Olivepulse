import { useState } from 'react';
import { IdCard, Save, UserRound } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { DetailList, Panel } from '../../components/ui/Panel.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { formatDate } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import { fetchProfile, updateProfile } from './profileApi.js';
import { EmployeeHrProfile } from '../org/EmployeeHrProfile.jsx';
import { EmployeeDocuments } from '../org/EmployeeDocuments.jsx';

const loadProfile = () => fetchProfile();

export function ProfilePage() {
  const { data: profile, error, loading, setData } = useApiData(loadProfile);
  const { me, hasPermission } = useAuth();

  return (
    <>
      <PageHeader title="My profile" description="Your details in OlivePulse." />
      {loading && <Spinner />}
      {error && <Alert tone="error">{error.message}</Alert>}
      {profile && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Panel title="Details" description="Managed by your administrator." icon={IdCard}>
            <DetailList
              items={[
                { label: 'Name', value: `${profile.firstName} ${profile.lastName}` },
                { label: 'Email', value: profile.email },
                { label: 'Employee code', value: profile.employeeCode },
                { label: 'Job title', value: profile.jobTitle || <span className="text-ink-muted">Not set</span> },
                { label: 'Joined', value: formatDate(profile.hiredOn) },
                { label: 'Role', value: profile.role?.name ?? '—' },
                {
                  label: 'Manager',
                  value: profile.manager?.displayName ?? <span className="text-ink-muted">No manager</span>,
                },
              ]}
            />
          </Panel>
          <EditableFields profile={profile} onSaved={setData} />
          {hasPermission('employee_hr.view_own') && (
            <EmployeeHrProfile employeeId={me.employee.id} className="lg:col-span-2" />
          )}
          {hasPermission('employee_documents.view_own') && (
            <EmployeeDocuments employeeId={me.employee.id} className="lg:col-span-2" />
          )}
        </div>
      )}
    </>
  );
}

function EditableFields({ profile, onSaved }) {
  const { refresh, hasPermission } = useAuth();
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [phone, setPhone] = useState(profile.phone ?? '');
  const [fieldErrors, setFieldErrors] = useState({});
  const [result, setResult] = useState(null);
  const [saving, setSaving] = useState(false);
  const canEdit = hasPermission('profile.update_own');

  const handleSubmit = async (event) => {
    event.preventDefault();
    setResult(null);
    if (!displayName.trim()) {
      setFieldErrors({ displayName: 'Enter a display name.' });
      return;
    }
    setFieldErrors({});
    setSaving(true);
    try {
      const { data, message } = await updateProfile({ displayName: displayName.trim(), phone: phone.trim() });
      onSaved(data);
      setResult({ tone: 'success', message });
      await refresh(); // the top bar shows the display name
    } catch (error) {
      if (error.code === 'VALIDATION_ERROR') setFieldErrors(error.fieldErrors);
      else setResult({ tone: 'error', message: error.message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Panel title="Your settings" description="You can change these yourself." icon={UserRound}>
      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
        {result && <Alert tone={result.tone}>{result.message}</Alert>}
        <TextField
          label="Display name"
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          error={fieldErrors.displayName}
          hint="How your name appears to colleagues."
          maxLength={150}
          disabled={!canEdit}
        />
        <TextField
          label="Phone (optional)"
          type="tel"
          autoComplete="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          error={fieldErrors.phone}
          maxLength={30}
          disabled={!canEdit}
        />
        {canEdit && (
          <div>
            <Button type="submit" icon={Save} loading={saving}>
              Save changes
            </Button>
          </div>
        )}
      </form>
    </Panel>
  );
}
