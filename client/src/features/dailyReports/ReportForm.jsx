import { Plus, Trash2 } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Checkbox } from '../../components/ui/Checkbox.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { SelectField } from '../../components/ui/SelectField.jsx';
import { TextAreaField } from '../../components/ui/TextAreaField.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { Tag } from '../../components/ui/Tag.jsx';
import { formatMinutes } from '../tasks/taskLabels.js';
import { WORK_TYPES } from './dailyReportLabels.js';
import { MAX_ENTRIES, emptyEntry } from './reportFormState.js';

/**
 * The fields of a daily report (decision D-48), shared by the author's editor (4A) and the Admin correction
 * page (4B). The parent owns the form state and decides what saving means.
 */

/**
 * Summary, work done (entries or "no work") and blockers / plan.
 * @param {{ form: object, setForm: Function, errors: Record<string, string>, tasks: object[], projects: object[],
 *           requireMinutes: boolean, noTasksText?: string }} props
 */
export function ReportFields({ form, setForm, errors, tasks, projects, requireMinutes, noTasksText }) {
  const set = (field) => (event) => setForm((prev) => ({ ...prev, [field]: event.target.value }));
  const setEntry = (index, changes) =>
    setForm((prev) => ({
      ...prev,
      entries: prev.entries.map((e, i) => (i === index ? { ...e, ...changes, auto: false } : e)),
    }));
  const totalMinutes = form.entries.reduce((sum, e) => sum + (Number(e.minutesSpent) || 0), 0);
  const count = form.entries.length;

  return (
    <>
      <Panel title="Summary">
        <TextAreaField
          label="What did you get done? (optional)"
          value={form.summary}
          onChange={set('summary')}
          error={errors.summary}
          maxLength={5000}
          rows={3}
        />
      </Panel>

      <Panel
        title="Work done"
        description={
          form.noWork
            ? 'No work to report'
            : `${count} ${count === 1 ? 'entry' : 'entries'}${totalMinutes ? ` · ${formatMinutes(totalMinutes)}` : ''}`
        }
      >
        <div className="flex flex-col gap-3">
          <Checkbox
            checked={form.noWork}
            onChange={(noWork) => setForm((prev) => ({ ...prev, noWork }))}
            label="No work to report"
          />
          {form.noWork ? (
            <TextAreaField
              label="Why is there no work to report?"
              value={form.noWorkReason}
              onChange={set('noWorkReason')}
              error={errors.noWorkReason ?? errors.noWork}
              maxLength={2000}
              rows={2}
              hint="For example: no tasks assigned yet, waiting for access."
            />
          ) : (
            <>
              {errors.entries && <Alert tone="error">{errors.entries}</Alert>}
              {form.entries.map((entry, index) => (
                <EntryEditor
                  key={index}
                  index={index}
                  entry={entry}
                  tasks={tasks}
                  projects={projects}
                  requireMinutes={requireMinutes}
                  noTasksText={noTasksText}
                  errors={errors}
                  onChange={(changes) => setEntry(index, changes)}
                  onRemove={() => setForm((prev) => ({ ...prev, entries: prev.entries.filter((_, i) => i !== index) }))}
                />
              ))}
              <div>
                <Button
                  variant="secondary"
                  icon={Plus}
                  disabled={count >= MAX_ENTRIES}
                  onClick={() => setForm((prev) => ({ ...prev, entries: [...prev.entries, emptyEntry()] }))}
                >
                  Add entry
                </Button>
              </div>
            </>
          )}
        </div>
      </Panel>

      <Panel title="Blockers and next steps">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextAreaField
            label="Blockers (optional)"
            value={form.blockers}
            onChange={set('blockers')}
            error={errors.blockers}
            maxLength={5000}
            rows={3}
          />
          <TextAreaField
            label="Plan for the next day (optional)"
            value={form.nextPlan}
            onChange={set('nextPlan')}
            error={errors.nextPlan}
            maxLength={5000}
            rows={3}
          />
        </div>
      </Panel>
    </>
  );
}

function EntryEditor({
  index,
  entry,
  tasks,
  projects,
  requireMinutes,
  noTasksText = 'No tasks assigned to you',
  errors,
  onChange,
  onRemove,
}) {
  const error = (name) => errors[`entries.${index}.${name}`];
  const taskOptions = tasks.map((t) => ({
    value: String(t.id),
    label: `${t.taskNo} · ${t.title}${t.status === 'COMPLETED' ? ' (completed)' : ''}`,
  }));
  // A task picked earlier that is no longer in the short list (e.g. completed long ago) stays selectable.
  if (entry.taskId && !taskOptions.some((o) => o.value === entry.taskId)) {
    taskOptions.unshift({ value: entry.taskId, label: entry.taskLabel || `Task ${entry.taskId}` });
  }
  const projectOptions = projects.map((p) => ({ value: String(p.id), label: `${p.projectCode} · ${p.name}` }));

  return (
    <Panel bodyClassName="p-3">
      {entry.auto && (
        <div className="mb-2">
          <Tag>Auto-filled from your tasks</Tag>
        </div>
      )}
      <div className="grid grid-cols-1 gap-3 @xl:grid-cols-[12rem_1fr_auto] @4xl:grid-flow-row-dense @4xl:grid-cols-[11rem_minmax(0,2fr)_10rem_minmax(0,1.5fr)_auto]">
        <SelectField
          label="Type"
          value={entry.workType}
          onChange={(e) => onChange({ workType: e.target.value })}
          options={WORK_TYPES}
        />
        {entry.workType === 'TASK' ? (
          <SelectField
            label="Task"
            value={entry.taskId}
            onChange={(e) => onChange({ taskId: e.target.value })}
            options={taskOptions}
            placeholder={taskOptions.length ? 'Choose a task…' : noTasksText}
            error={error('taskId')}
          />
        ) : (
          <SelectField
            label={entry.workType === 'PROJECT' ? 'Project' : 'Project (optional)'}
            value={entry.projectId}
            onChange={(e) => onChange({ projectId: e.target.value })}
            options={projectOptions}
            placeholder={entry.workType === 'PROJECT' ? 'Choose a project…' : 'No project'}
            error={error('projectId')}
          />
        )}
        <div className="flex items-end @4xl:order-last">
          <Button variant="ghost" icon={Trash2} iconOnly label={`Remove entry ${index + 1}`} onClick={onRemove} />
        </div>
        <TextAreaField
          label="What did you do?"
          value={entry.description}
          onChange={(e) => onChange({ description: e.target.value })}
          error={error('description')}
          maxLength={5000}
          rows={2}
          className="@xl:col-span-3 @4xl:col-span-full"
        />
        <TextField
          label={requireMinutes ? 'Time spent (minutes)' : 'Time spent in minutes (optional)'}
          type="number"
          inputMode="numeric"
          min={0}
          max={1440}
          value={entry.minutesSpent}
          onChange={(e) => onChange({ minutesSpent: e.target.value })}
          error={error('minutesSpent')}
          hint={entry.minutesSpent !== '' ? `= ${formatMinutes(entry.minutesSpent)}` : undefined}
        />
        <TextField
          label="Progress note (optional)"
          value={entry.progressNote}
          onChange={(e) => onChange({ progressNote: e.target.value })}
          error={error('progressNote')}
          maxLength={2000}
          className="@xl:col-span-2 @4xl:col-span-1"
        />
      </div>
    </Panel>
  );
}
