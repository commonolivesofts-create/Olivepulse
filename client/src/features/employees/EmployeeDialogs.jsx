import { useState } from 'react';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useAuth } from '../auth/authContext.js';
import { ManagerSelect } from './ManagerSelect.jsx';
import { changeManager, changeStatus } from './employeesApi.js';

/** Change who an employee reports to. The server blocks loops and invalid managers (D-17). */
export function ChangeManagerDialog({ employee, open, onClose, onSaved }) {
  const { me } = useAuth();
  const [managerId, setManagerId] = useState(employee.manager ? String(employee.manager.id) : '');
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const { data, message } = await changeManager(employee.id, managerId ? Number(managerId) : null);
      onSaved(data, message);
    } catch (err) {
      setError(err.fieldErrors?.managerEmployeeId ?? err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Change manager"
      description={`Who should ${employee.displayName} report to?`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={save} loading={saving}>
            Save
          </Button>
        </>
      }
    >
      <ManagerSelect
        value={managerId}
        onChange={setManagerId}
        excludeIds={[employee.id]}
        allowNone={me.role.code === 'ADMIN'}
        label="New reporting manager"
        error={error ?? undefined}
        hint="People who report to this employee cannot be chosen."
      />
    </Dialog>
  );
}

/**
 * Deactivate or reactivate. Deactivating someone with direct reports asks where to move them (D-17),
 * and signs the person out everywhere (AC-02).
 */
export function StatusDialog({ employee, open, onClose, onSaved }) {
  const deactivating = employee.status === 'ACTIVE';
  const reportCount = employee.directReports.length;
  const [moveTo, setMoveTo] = useState(employee.manager ? String(employee.manager.id) : '');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (deactivating && reportCount > 0 && !moveTo) {
      setErrors({ moveReportsToEmployeeId: 'Choose who their team should report to.' });
      return;
    }
    setSaving(true);
    setErrors({});
    setFormError(null);
    try {
      const { data, message } = await changeStatus(employee.id, {
        status: deactivating ? 'INACTIVE' : 'ACTIVE',
        moveReportsToEmployeeId: deactivating && reportCount > 0 ? Number(moveTo) : undefined,
        reason: reason.trim() || undefined,
      });
      onSaved(data, message);
    } catch (err) {
      setErrors(err.fieldErrors);
      setFormError(err.details ? null : err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={deactivating ? `Deactivate ${employee.displayName}?` : `Reactivate ${employee.displayName}?`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button variant={deactivating ? 'danger' : 'primary'} onClick={save} loading={saving}>
            {deactivating ? 'Deactivate' : 'Reactivate'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {formError && <Alert tone="error">{formError}</Alert>}
        <p className="text-ink-muted">
          {deactivating
            ? 'They will be signed out on every device and cannot sign in. Their history (tasks, reports, audit) is kept.'
            : employee.account?.status === 'DISABLED' && !employee.account?.emailVerifiedAt
              ? 'They have not activated their account yet. Send a new invitation after reactivating.'
              : 'They will be able to sign in again with their existing password.'}
        </p>
        {deactivating && reportCount > 0 && (
          <ManagerSelect
            value={moveTo}
            onChange={setMoveTo}
            excludeIds={[employee.id]}
            label={`Move their ${reportCount} direct report${reportCount === 1 ? '' : 's'} to`}
            error={errors.moveReportsToEmployeeId}
          />
        )}
        <TextField
          label="Reason (optional)"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          hint="Saved in the audit log."
          maxLength={500}
        />
      </div>
    </Dialog>
  );
}
