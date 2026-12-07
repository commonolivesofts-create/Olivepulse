import { useCallback, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { ListPlus, Save } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { FileList, FilePicker } from '../../components/ui/Attachments.jsx';
import { checkLocalFile } from '../../components/ui/attachmentRules.js';
import { BackLink } from '../../components/ui/BackLink.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { SearchSelect } from '../../components/ui/SearchSelect.jsx';
import { SelectField } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { TextAreaField } from '../../components/ui/TextAreaField.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { useAuth } from '../auth/authContext.js';
import { PRIORITIES } from '../projects/projectLabels.js';
import { approverGroups, formatMinutes, fromDueAt, toDueAt } from './taskLabels.js';
import {
  createTask,
  fetchApproverOptions,
  fetchAssigneeOptions,
  fetchTask,
  fetchTaskProjectOptions,
  updateTask,
  uploadTaskFile,
} from './tasksApi.js';

const MAX_MINUTES = 100000;
const MAX_FILES = 10;
/** "Assigned by: Self (no approval needed)" (D-132). */
const SELF = 'self';
/** One task per person, at most this many (D-115). */
const MAX_ASSIGNEES = 25;
const loadProjects = (signal) => fetchTaskProjectOptions(signal);

/** /tasks/new — also opened from a project as /tasks/new?projectId=… (TSK-002). */
export function NewTaskPage() {
  useDocumentTitle('New task');
  const [searchParams] = useSearchParams();
  const projectId = searchParams.get('projectId') ?? '';

  return (
    <>
      <BackLink to={projectId ? `/projects/${projectId}` : '/tasks/mine'}>{projectId ? 'Project' : 'Tasks'}</BackLink>
      <TaskForm
        mode="create"
        title="New task"
        description="Tasks can stand alone or belong to a project."
        initial={{
          title: '',
          description: '',
          projectId,
          // Empty: choosing someone else must never also create a copy for yourself (D-115).
          assigneeIds: [],
          // D-132: "Self" — an ordinary To do task; choosing someone else asks for their approval.
          approverId: SELF,
          priority: 'MEDIUM',
          startOn: '',
          dueDate: '',
          dueTime: '',
          estimatedMinutes: '',
        }}
      />
    </>
  );
}

export function EditTaskPage() {
  const { id } = useParams();
  const load = useCallback((signal) => fetchTask(id, signal), [id]);
  const { data: task, error, loading } = useApiData(load);
  useDocumentTitle(task ? `Edit ${task.taskNo}` : 'Edit task');

  return (
    <>
      <BackLink to={`/tasks/${id}`}>{task?.taskNo ?? 'Task'}</BackLink>
      {!task?.can.update && <PageHeader title="Edit task" />}
      {loading && !task && <Spinner />}
      {error && <Alert tone="error">{error.message}</Alert>}
      {task && !task.can.update && (
        <Alert tone="info">
          {['COMPLETED', 'CANCELLED'].includes(task.status)
            ? 'This task is closed. Reopen or restore it on the task page to make changes.'
            : 'You can look at this task but not edit it.'}
        </Alert>
      )}
      {task?.can.update && (
        <TaskForm
          mode="edit"
          title="Edit task"
          task={task}
          initial={{
            title: task.title,
            description: task.description ?? '',
            projectId: task.project ? String(task.project.id) : '',
            // Assignees are chosen only when creating ("Reassign" changes them later), but the form counts them.
            assigneeIds: [],
            approverId: task.approver ? String(task.approver.id) : '',
            priority: task.priority,
            startOn: task.startOn ?? '',
            dueDate: fromDueAt(task.dueAt).date,
            dueTime: fromDueAt(task.dueAt).time,
            estimatedMinutes: task.estimatedMinutes ?? '',
          }}
        />
      )}
    </>
  );
}

function validate(values) {
  const errors = {};
  if (!values.title.trim()) errors.title = 'Enter a task title.';
  if (values.dueTime && !values.dueDate) errors.dueAt = 'Choose a due date for this time.';
  if (values.startOn && values.dueDate && values.dueDate < values.startOn) {
    errors.dueAt = 'The due date cannot be before the start date.';
  }
  const minutes = String(values.estimatedMinutes).trim();
  if (minutes && (!/^\d+$/.test(minutes) || Number(minutes) > MAX_MINUTES)) {
    errors.estimatedMinutes = `Enter whole minutes from 0 to ${MAX_MINUTES}.`;
  }
  return errors;
}

/** Form values → API body. */
const toBody = (values) => ({
  title: values.title,
  description: values.description,
  projectId: values.projectId ? Number(values.projectId) : null,
  priority: values.priority,
  startOn: values.startOn || null,
  dueAt: toDueAt(values.dueDate, values.dueTime),
  estimatedMinutes: String(values.estimatedMinutes).trim() === '' ? null : Number(values.estimatedMinutes),
});

/**
 * Shared create/edit form. The assignees are chosen here when creating — several people get one task each (D-115);
 * later each task's assignee changes with "Reassign".
 */
const FORM_ID = 'task-form';

function TaskForm({ mode, initial, task, title, description }) {
  const navigate = useNavigate();
  const { me, hasPermission } = useAuth();
  const [values, setValues] = useState(initial);
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  // Files chosen before the task exists; they are uploaded right after it is created (D-103).
  const [pending, setPending] = useState([]);
  const [fileErrors, setFileErrors] = useState([]);
  const canAttach = mode === 'create' && hasPermission('tasks.attach');
  const canAssign = mode === 'create' && hasPermission('tasks.assign');

  const { data: projects, error: projectsError } = useApiData(loadProjects);
  const loadAssignees = useCallback(
    (signal) =>
      canAssign ? fetchAssigneeOptions(values.projectId || undefined, signal) : Promise.resolve({ data: [] }),
    [canAssign, values.projectId],
  );
  const { data: assignees, loading: assigneesLoading } = useApiData(loadAssignees);
  // "Assigned by" (D-119, D-120, D-132): an Employee may ask a manager or Lead to approve the new task; "Self", the
  // default, is an ordinary To do task. Once sent for approval, "Self" is no longer offered (only another approver).
  const choosesApprover = mode === 'create' || Boolean(task?.can.changeApprover);
  const loadApprovers = useCallback(
    (signal) =>
      choosesApprover
        ? fetchApproverOptions(values.projectId || undefined, signal)
        : Promise.resolve({ data: { available: false, options: [] } }),
    [choosesApprover, values.projectId],
  );
  const { data: approvals } = useApiData(loadApprovers);
  const showApprover = Boolean(approvals?.available);
  const offersSelf = mode === 'create';
  const approverChoices = [
    ...(offersSelf
      ? [
          {
            options: [
              { value: SELF, label: 'Self (no approval needed)', description: 'Starts at once as a To do task' },
            ],
          },
        ]
      : []),
    ...approverGroups(approvals?.options),
  ];
  const approverValue = approverChoices.some((group) => group.options.some((o) => o.value === values.approverId))
    ? values.approverId
    : '';
  const asksApproval = showApprover && approverValue !== '' && approverValue !== SELF;
  // Employees choose only themselves (matrix 3.3) — unless they lead the chosen project (D-93).
  const canChooseAssignee = canAssign && (me.role.dataScope !== 'SELF' || (assignees?.length ?? 0) > 1);

  const set = (field) => (event) => setValues((prev) => ({ ...prev, [field]: event.target.value }));

  const projectOptions = (projects ?? []).map((p) => ({ value: String(p.id), label: `${p.projectCode} · ${p.name}` }));
  // An archived project cannot take new tasks, but a task already in one keeps showing it.
  if (task?.project && !projectOptions.some((o) => o.value === String(task.project.id))) {
    projectOptions.unshift({
      value: String(task.project.id),
      label: `${task.project.projectCode} · ${task.project.name}${task.project.archived ? ' (archived)' : ''}`,
    });
  }
  const assigneeOptions = (assignees ?? []).map((p) => ({
    value: String(p.id),
    label: `${p.displayName}${p.id === me.employee.id ? ' (you)' : ''}`,
    description: p.jobTitle ?? p.employeeCode,
    group: p.group,
  }));
  const grouped = assigneeOptions.some((o) => o.group === 'OTHER');
  const assigneeGroups = grouped
    ? [
        { label: 'Team members', options: assigneeOptions.filter((o) => o.group === 'MEMBER') },
        { label: 'All employees', options: assigneeOptions.filter((o) => o.group === 'OTHER') },
      ]
    : [{ options: assigneeOptions }];
  // The people chosen who are still on offer (changing the project can take someone off the list).
  const chosenIds = assignees
    ? values.assigneeIds.filter((value) => assigneeOptions.some((o) => o.value === value))
    : values.assigneeIds;
  const joining = (assignees ?? []).filter((p) => p.addsToProject && chosenIds.includes(String(p.id)));
  let assigneeHint = 'You, or people who report to you (directly or indirectly).';
  if (grouped) assigneeHint = 'Choosing someone from “All employees” adds them to this project as a member.';
  else if (values.projectId) assigneeHint = 'Members of the project from your team.';
  if (joining.length === 1) {
    assigneeHint = `${chosenIds.length > 1 ? `${joining[0].displayName} will` : 'This person will'} be added to the project as a member.`;
  }
  if (joining.length > 1) assigneeHint = `${joining.length} people will be added to the project as members.`;
  // D-115: one task each.
  if (chosenIds.length > 1)
    assigneeHint = `Each person gets their own copy of the task (${chosenIds.length} tasks). ${assigneeHint}`;

  const pick = (files) => {
    const problems = [];
    const allowed = files.filter((file) => {
      const problem = checkLocalFile(file);
      if (problem) problems.push(problem);
      return !problem;
    });
    const room = MAX_FILES - pending.length;
    if (allowed.length > room) problems.push(`A task can have at most ${MAX_FILES} files.`);
    setPending((prev) => [...prev, ...allowed.slice(0, Math.max(0, room))]);
    setFileErrors(problems);
  };

  /** Uploads the chosen files to the new task (and its copies, D-118), one by one; returns the names that failed. */
  const uploadPending = async (taskId, toCopies) => {
    const failed = [];
    for (const file of pending) {
      try {
        await uploadTaskFile(taskId, file, { toCopies });
      } catch (error) {
        failed.push(`${file.name} (${error.message})`);
      }
    }
    return failed;
  };
  const handleSubmit = async (event) => {
    event.preventDefault();
    setFormError(null);
    const errors = validate(values);
    if (canChooseAssignee && chosenIds.length === 0) errors.assigneeEmployeeIds = 'Choose who will do this task.';
    if (chosenIds.length > MAX_ASSIGNEES) errors.assigneeEmployeeIds = `Choose at most ${MAX_ASSIGNEES} people.`;
    if (showApprover && !approverValue) {
      errors.approverEmployeeId = offersSelf
        ? 'Choose Self or who assigns this task to you.'
        : 'Choose who approves it.';
    }
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    const body = toBody(values);
    setSaving(true);
    try {
      if (mode === 'create') {
        const { data, message } = await createTask({
          ...body,
          assigneeEmployeeIds: canChooseAssignee ? chosenIds.map(Number) : undefined,
          approverEmployeeId: asksApproval ? Number(approverValue) : undefined,
        });
        const failed = await uploadPending(data.id, data.copies.length > 1);
        const created =
          message?.replace(/^Task created\./, `Task ${data.taskNo} created.`) ?? `Task ${data.taskNo} created.`;
        navigate(`/tasks/${data.id}`, {
          state: {
            flash:
              failed.length > 0
                ? { tone: 'warning', message: `${created} These files could not be attached: ${failed.join(', ')}.` }
                : { tone: 'success', message: created },
          },
        });
      } else {
        const before = toBody(initial);
        const changes = Object.fromEntries(
          Object.entries(body).filter(([field, value]) => String(value ?? '') !== String(before[field] ?? '')),
        );
        if (asksApproval && approverValue !== initial.approverId) changes.approverEmployeeId = Number(approverValue);
        if (Object.keys(changes).length > 0) await updateTask(task.id, { ...changes, rowVersion: task.rowVersion });
        navigate(`/tasks/${task.id}`, { state: { flash: { tone: 'success', message: 'Task saved.' } } });
      }
    } catch (error) {
      if (error.details) setFieldErrors(error.fieldErrors);
      setFormError(error.message);
      setSaving(false);
    }
  };

  return (
    <>
      {/* The buttons sit in the page header, top right; form={FORM_ID} links Create/Save to the form below. */}
      <PageHeader
        title={title}
        description={description}
        actions={
          <>
            <Button variant="secondary" onClick={() => navigate(-1)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" form={FORM_ID} icon={mode === 'create' ? ListPlus : Save} loading={saving}>
              {mode === 'create' ? 'Create task' : 'Save changes'}
            </Button>
          </>
        }
      />
      <form id={FORM_ID} onSubmit={handleSubmit} noValidate className="op-form">
        {formError && <Alert tone="error">{formError}</Alert>}

        <Panel title="Task">
          <div className="op-fields grid grid-cols-1 gap-x-4 gap-y-3 @lg:grid-cols-2 @3xl:grid-cols-3 @5xl:grid-cols-4">
            <TextField
              label="Title"
              value={values.title}
              onChange={set('title')}
              error={fieldErrors.title}
              maxLength={200}
              className="col-span-full"
              autoFocus={mode === 'create'}
            />
            <TextAreaField
              label="Details (optional)"
              value={values.description}
              onChange={set('description')}
              error={fieldErrors.description}
              maxLength={10000}
              className="col-span-full"
            />
            <SelectField
              label="Project"
              value={values.projectId}
              onChange={set('projectId')}
              options={projectOptions}
              placeholder={projects || projectsError ? 'No project' : 'Loading…'}
              error={fieldErrors.projectId ?? (projectsError ? 'Could not load projects.' : undefined)}
              hint="Optional. Only open projects you can see are listed."
            />
            {canChooseAssignee ? (
              <SearchSelect
                label="Assignees"
                multiple
                value={chosenIds}
                onChange={(next) => {
                  setValues((prev) => ({ ...prev, assigneeIds: next }));
                  // A new choice answers "Choose who will do this task."
                  setFieldErrors(({ assigneeEmployeeIds: _done, ...rest }) => rest);
                }}
                groups={assigneeGroups}
                placeholder={assigneesLoading && !assignees ? 'Loading…' : 'Choose people…'}
                error={fieldErrors.assigneeEmployeeIds ?? fieldErrors.assigneeEmployeeId}
                hint={assigneeHint}
              />
            ) : (
              <TextField
                label="Assignee"
                value={mode === 'create' ? `${me.employee.displayName} (you)` : task.assignee.displayName}
                disabled
                error={fieldErrors.assigneeEmployeeId}
                hint={
                  mode === 'create'
                    ? 'You can create tasks for yourself.'
                    : 'Use “Reassign” on the task page to change it.'
                }
              />
            )}
            {showApprover && (
              <SearchSelect
                label="Assigned by"
                value={approverValue}
                onChange={(value) => {
                  setValues((prev) => ({ ...prev, approverId: value }));
                  setFieldErrors(({ approverEmployeeId: _done, ...rest }) => rest);
                }}
                groups={approverChoices}
                placeholder="Choose who approves it…"
                error={fieldErrors.approverEmployeeId}
                hint={
                  asksApproval
                    ? 'Your task waits until this person approves it. They are told at once.'
                    : 'Self: the task starts at once. Did a manager or Lead give it to you? Choose them: it waits for their approval.'
                }
                className="col-span-full"
              />
            )}
          </div>
        </Panel>

        <Panel title="Priority and dates">
          <div className="op-fields grid grid-cols-1 gap-x-4 gap-y-3 @lg:grid-cols-2 @3xl:grid-cols-3 @5xl:grid-cols-4">
            <SelectField label="Priority" value={values.priority} onChange={set('priority')} options={PRIORITIES} />
            <TextField
              label="Estimated time in minutes (optional)"
              type="number"
              inputMode="numeric"
              min={0}
              max={MAX_MINUTES}
              value={values.estimatedMinutes}
              onChange={set('estimatedMinutes')}
              error={fieldErrors.estimatedMinutes}
              hint={
                values.estimatedMinutes !== ''
                  ? `= ${formatMinutes(values.estimatedMinutes)}`
                  : 'For example 90 for 1 h 30 min.'
              }
            />
            <TextField
              label="Start date (optional)"
              type="date"
              value={values.startOn}
              onChange={set('startOn')}
              error={fieldErrors.startOn}
            />
            <div className="grid grid-cols-[1fr_8rem] gap-2">
              <TextField
                label="Due date (optional)"
                type="date"
                value={values.dueDate}
                onChange={set('dueDate')}
                error={fieldErrors.dueAt}
              />
              <TextField
                label="Due time"
                type="time"
                value={values.dueTime}
                onChange={set('dueTime')}
                hint="Empty = end of day"
              />
            </div>
          </div>
        </Panel>

        {canAttach && (
          <Panel title="Files (optional)">
            <div className="flex flex-col gap-3">
              {fileErrors.length > 0 && (
                <Alert tone="error" title="Some files were not added">
                  <ul className="list-disc pl-4">
                    {fileErrors.map((text) => (
                      <li key={text}>{text}</li>
                    ))}
                  </ul>
                </Alert>
              )}
              <FileList
                files={pending.map((file, index) => ({
                  id: `${index}-${file.name}`,
                  name: file.name,
                  byteSize: file.size,
                  mimeType: file.type,
                  canRemove: true,
                  index,
                }))}
                onRemove={(file) => setPending((prev) => prev.filter((_, i) => i !== file.index))}
                emptyText="No files chosen."
              />
              <div className="flex flex-wrap items-center gap-3">
                <FilePicker onPick={pick} disabled={saving || pending.length >= MAX_FILES} />
                <p className="text-small text-ink-muted">
                  Up to {MAX_FILES} files, 10 MB each. They are attached when you create the task.
                </p>
              </div>
            </div>
          </Panel>
        )}
      </form>
    </>
  );
}
