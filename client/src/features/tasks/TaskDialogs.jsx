import { useCallback, useState } from 'react';
import { Send, ThumbsDown, UserRoundCog } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { SearchSelect } from '../../components/ui/SearchSelect.jsx';
import { TextAreaField } from '../../components/ui/TextAreaField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useAuth } from '../auth/authContext.js';
import { approverGroups, moveLabel, taskStatus } from './taskLabels.js';
import {
  assignTask,
  fetchApproverOptions,
  fetchAssigneeOptions,
  rejectTask,
  resubmitTask,
  transitionTask,
} from './tasksApi.js';

/**
 * Hand the task to someone else, within the assignment matrix (3.3) and the project's members — or, for the project's
 * Lead, to anyone: people outside the project are added to it (D-93, D-95).
 */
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
      label: `${person.displayName}${person.id === me.employee.id ? ' (you)' : ''}`,
      description: person.jobTitle ?? person.employeeCode,
      group: person.group,
      addsToProject: person.addsToProject,
    }));
  const grouped = options.some((o) => o.group === 'OTHER');
  const groups = grouped
    ? [
        { label: 'Team members', options: options.filter((o) => o.group === 'MEMBER') },
        { label: 'All employees', options: options.filter((o) => o.group === 'OTHER') },
      ]
    : [{ options }];
  let hint = task.project ? 'Only members of the project are listed.' : undefined;
  if (grouped) hint = 'Choosing someone from “All employees” adds them to this project as a member.';
  if (options.find((o) => o.value === employeeId)?.addsToProject) {
    hint = 'This person will be added to the project as a member.';
  }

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
        <SearchSelect
          label="New assignee"
          value={employeeId}
          onChange={setEmployeeId}
          groups={groups}
          placeholder={people ? (options.length ? 'Choose a person…' : 'Nobody else can take this task') : 'Loading…'}
          disabled={!people || options.length === 0}
          error={error}
          hint={hint}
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

/** Rejecting a task that waits for approval (D-124): the reason is required and the employee reads it. */
export function RejectDialog({ task, onClose, onSaved }) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState(null);
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!reason.trim()) {
      setError('Say why the task is rejected.');
      return;
    }
    setSaving(true);
    setError(null);
    setFormError(null);
    try {
      const { data, message } = await rejectTask(task.id, reason.trim(), task.rowVersion);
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
      title="Reject this task?"
      description={`${task.assignee.displayName} can change it and send it again.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button variant="danger" icon={ThumbsDown} onClick={save} loading={saving}>
            Reject
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {formError && <Alert tone="error">{formError}</Alert>}
        <TextAreaField
          label="Reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          error={error}
          maxLength={1000}
          rows={3}
          hint="Shown to the employee and saved in the task history."
        />
      </div>
    </Dialog>
  );
}

/**
 * Sending a rejected (or withdrawn) task again (D-124): to the same or another person in "Assigned by". It waits for
 * approval again.
 */
export function ResubmitDialog({ task, onClose, onSaved }) {
  const load = useCallback((signal) => fetchApproverOptions(task.project?.id, signal), [task.project?.id]);
  const { data: approvals, error: loadError } = useApiData(load);
  const [approverId, setApproverId] = useState(task.approver ? String(task.approver.id) : '');
  const [error, setError] = useState(null);
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const choices = approverGroups(approvals?.options);
  const value = approvals?.options.some((p) => String(p.id) === approverId) ? approverId : '';

  const save = async () => {
    if (!value) {
      setError('Choose who assigns this task to you.');
      return;
    }
    setSaving(true);
    setError(null);
    setFormError(null);
    try {
      const { data, message } = await resubmitTask(task.id, Number(value), task.rowVersion);
      onSaved(data, message);
    } catch (err) {
      setError(err.fieldErrors.approverEmployeeId ?? null);
      setFormError(err.fieldErrors.approverEmployeeId ? null : err.message);
      setSaving(false);
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title="Send for approval again"
      description="Change the task first if you need to; it waits for approval again."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button icon={Send} onClick={save} loading={saving} disabled={!approvals}>
            Send again
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {(formError || loadError) && <Alert tone="error">{formError ?? loadError.message}</Alert>}
        <SearchSelect
          label="Assigned by"
          value={value}
          onChange={setApproverId}
          groups={choices}
          placeholder={approvals ? 'Choose who approves it…' : 'Loading…'}
          disabled={!approvals}
          error={error}
          hint="The same person or someone else. They are told at once."
        />
      </div>
    </Dialog>
  );
}
