import { useCallback, useState } from 'react';
import { UserRoundCog } from 'lucide-react';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { SelectField } from '../../components/ui/SelectField.jsx';
import { TextAreaField } from '../../components/ui/TextAreaField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useAuth } from '../auth/authContext.js';
import { moveLabel, taskStatus } from './taskLabels.js';
import { assignTask, fetchAssigneeOptions, transitionTask } from './tasksApi.js';

/** Hand the task to someone else, within the assignment matrix (3.3) and the project's members. */
export function ReassignDialog({ task, onClose, onSaved }) {
  const { me } = useAuth();
  const load = useCallback((signal) => fetchAssigneeOptions(task.project?.id, signal), [task.project?.id]);
  const { data: people, error: loadError } = useApiData(load);
  const [employeeId, setEmployeeId] = useState('');
  const [error, setError] = useState(null);
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);

  const options = (people ?? [])
    .filter((person) => person.id !== task.assignee.id)
    .map((person) => ({
      value: String(person.id),
      label: `${person.displayName}${person.id === me.employee.id ? ' (you)' : ''} · ${person.employeeCode}`,
    }));

  const save = async () => {
    if (!employeeId) {
      setError('Choose a person.');
      return;
    }
    setSaving(true);
    setError(null);
    setFormError(null);
    try {
      const { data, message } = await assignTask(task.id, Number(employeeId), task.rowVersion);
      onSaved(data, message);
    } catch (err) {
      setError(err.fieldErrors.assigneeEmployeeId ?? null);
      setFormError(err.fieldErrors.assigneeEmployeeId ? null : err.message);
      setSaving(false);
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title="Reassign task"
      description={`Currently assigned to ${task.assignee.displayName}.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button icon={UserRoundCog} onClick={save} loading={saving}>
            Reassign
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {(formError || loadError) && <Alert tone="error">{formError ?? 'Could not load people.'}</Alert>}
        <SelectField
          label="New assignee"
          value={employeeId}
          onChange={(e) => setEmployeeId(e.target.value)}
          options={options}
          placeholder={people ? (options.length ? 'Choose a person…' : 'Nobody else can take this task') : 'Loading…'}
          disabled={!people || options.length === 0}
          error={error}
          hint={task.project ? 'Only members of the project are listed.' : undefined}
        />
      </div>
    </Dialog>
  );
}

const REASONS = {
  BLOCKED: { label: 'What is blocking it?', missing: 'Say what is blocking the task.' },
  CANCELLED: { label: 'Why is it cancelled?', missing: 'Say why the task is cancelled.' },
};

/** Status moves that need a few words: blocking, cancelling, reopening (D-8, D-36). */
export function TransitionDialog({ task, move, onClose, onSaved }) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState(null);
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const label = moveLabel(task.status, move.to);

  const save = async () => {
    if (move.reasonRequired && !reason.trim()) {
      setError(REASONS[move.to]?.missing ?? 'Say why the task is reopened.');
      return;
    }
    setSaving(true);
    setError(null);
    setFormError(null);
    try {
      const { data, message } = await transitionTask(task.id, move.to, task.rowVersion, reason.trim() || undefined);
      onSaved(data, message);
    } catch (err) {
      setError(err.fieldErrors.reason ?? null);
      setFormError(err.fieldErrors.reason ? null : err.message);
      setSaving(false);
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={`${label}?`}
      description={`${taskStatus(task.status).label} → ${taskStatus(move.to).label}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={save} loading={saving}>
            {label}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {formError && <Alert tone="error">{formError}</Alert>}
        <TextAreaField
          label={REASONS[move.to]?.label ?? (move.reasonRequired ? 'Reason' : 'Note (optional)')}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          error={error}
          maxLength={1000}
          rows={3}
          hint="Saved in the task history."
        />
      </div>
    </Dialog>
  );
}
