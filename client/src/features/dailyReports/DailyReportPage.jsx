import { useCallback, useState } from 'react';
import { Link, useParams } from 'react-router';
import { CalendarCog, Plus, RefreshCw, Save, Send, Trash2 } from 'lucide-react';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Checkbox } from '../../components/ui/Checkbox.jsx';
import { LinkButton } from '../../components/ui/LinkButton.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { SelectField } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { TextAreaField } from '../../components/ui/TextAreaField.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDate, formatDateTime } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import { formatMinutes } from '../tasks/taskLabels.js';
import { fetchTaskProjectOptions } from '../tasks/tasksApi.js';
import { DailyUpdatesTabs, DayStateBadge, ReportContent } from './DailyReportParts.jsx';
import { WORK_TYPES, dayOffLabel, endOfDayLabel, excuseLabel } from './dailyReportLabels.js';
import { fetchMyDay, fetchReportTaskOptions, saveMyDay, submitMyDay } from './dailyReportsApi.js';

const MAX_ENTRIES = 50;
const loadTasks = (signal) => fetchReportTaskOptions(signal);
const loadProjects = (signal) => fetchTaskProjectOptions(signal);
const emptyEntry = () => ({
  workType: 'TASK',
  taskId: '',
  projectId: '',
  description: '',
  minutesSpent: '',
  progressNote: '',
});

/** /daily-updates/today and /daily-updates/day/:date (DAY-004 … DAY-006). Remounts for each date. */
export function DailyReportPage() {
  const { date = 'today' } = useParams();
  return <DailyReport key={date} dateParam={date} />;
}

function formFrom(report) {
  if (!report) {
    return {
      summary: '',
      blockers: '',
      nextPlan: '',
      noWork: false,
      noWorkReason: '',
      entries: [emptyEntry()],
      changeReason: '',
    };
  }
  return {
    summary: report.summary ?? '',
    blockers: report.blockers ?? '',
    nextPlan: report.nextPlan ?? '',
    noWork: report.noWork,
    noWorkReason: report.noWorkReason ?? '',
    entries: report.entries.map((e) => ({
      workType: e.workType,
      taskId: e.task ? String(e.task.id) : '',
      projectId: e.project ? String(e.project.id) : '',
      description: e.description ?? '',
      minutesSpent: e.minutesSpent ?? '',
      progressNote: e.progressNote ?? '',
    })),
    changeReason: '',
  };
}

function toBody(form, report) {
  return {
    summary: form.summary,
    blockers: form.blockers,
    nextPlan: form.nextPlan,
    noWork: form.noWork,
    noWorkReason: form.noWork ? form.noWorkReason : null,
    entries: form.noWork
      ? []
      : form.entries.map((e) => ({
          workType: e.workType,
          taskId: e.workType === 'TASK' && e.taskId ? Number(e.taskId) : null,
          projectId: e.workType !== 'TASK' && e.projectId ? Number(e.projectId) : null,
          description: e.description,
          minutesSpent: String(e.minutesSpent).trim() === '' ? null : Number(e.minutesSpent),
          progressNote: e.progressNote,
        })),
    updatedAt: report?.updatedAt ?? null,
    changeReason: report?.status === 'SUBMITTED' ? form.changeReason : undefined,
  };
}

function DailyReport({ dateParam }) {
  const { hasPermission } = useAuth();
  const load = useCallback((signal) => fetchMyDay(dateParam, signal), [dateParam]);
  const { data: day, error, loading, setData, reload } = useApiData(load);
  // Kept here, outside the editor, so the message survives the editor remounting with the saved report.
  const [flash, setFlash] = useState(null);
  useDocumentTitle(dateParam === 'today' ? "Today's update" : `Daily update ${dateParam}`);

  if (loading && !day) return <Spinner />;
  const header = (
    <>
      <PageHeader title="Daily updates" />
      <DailyUpdatesTabs />
    </>
  );
  if (error) {
    return (
      <>
        {header}
        <Alert tone="error" title="Could not open this day">
          {error.fieldErrors?.date ?? error.message}
        </Alert>
      </>
    );
  }
  if (!day.setup) {
    return (
      <>
        {header}
        <Alert tone="info" title="Daily reporting is not set up yet">
          {hasPermission('work_calendar.configure') ? (
            <span className="flex flex-wrap items-center gap-3">
              Choose the company time zone and working days first.
              <LinkButton to="/admin/work-calendar" icon={CalendarCog}>
                Set up the work calendar
              </LinkButton>
            </span>
          ) : (
            'An Admin needs to set up the work calendar before reports can be written.'
          )}
        </Alert>
      </>
    );
  }

  return (
    <>
      {header}
      {/* Remount the form whenever the server returns a new version of the report. */}
      <DayEditor
        key={day.report?.updatedAt ?? 'new'}
        day={day}
        flash={flash}
        setFlash={setFlash}
        onSaved={(data, message) => {
          setData(data);
          setFlash({ tone: 'success', message });
        }}
        onReload={() => {
          setFlash(null);
          reload();
        }}
      />
    </>
  );
}

function DayEditor({ day, flash, setFlash, onSaved, onReload }) {
  const { report } = day;
  const submitted = report?.status === 'SUBMITTED';
  const [form, setForm] = useState(() => formFrom(report));
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(null);
  const { data: tasks } = useApiData(loadTasks);
  const { data: projects } = useApiData(loadProjects);

  const set = (field) => (event) => setForm((prev) => ({ ...prev, [field]: event.target.value }));
  const setEntry = (index, changes) =>
    setForm((prev) => ({ ...prev, entries: prev.entries.map((e, i) => (i === index ? { ...e, ...changes } : e)) }));

  const run = async (kind) => {
    setBusy(kind);
    setErrors({});
    setFlash(null);
    try {
      const action = kind === 'submit' ? submitMyDay : saveMyDay;
      const { data, message } = await action(day.date, toBody(form, report));
      onSaved(data, message);
    } catch (err) {
      setErrors(err.fieldErrors ?? {});
      setFlash({ tone: 'error', message: err.message, stale: err.code === 'REPORT_CHANGED' });
      setBusy(null);
    }
  };
  const message = flash;

  const late = !submitted && new Date() > new Date(day.cutoffAt);
  const dayOff = dayOffLabel(day);
  const title = day.date === day.today ? `Today · ${formatDate(day.date)}` : formatDate(day.date);
  const totalMinutes = form.entries.reduce((sum, e) => sum + (Number(e.minutesSpent) || 0), 0);

  return (
    <div className="flex max-w-4xl flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-heading text-[20px] font-semibold text-ink">{title}</h2>
        <DayStateBadge state={day.state} />
        {dayOff && <span className="text-ink-muted">{dayOff}</span>}
      </div>

      {message && (
        <Alert tone={message.tone}>
          <span className="flex flex-wrap items-center gap-3">
            {message.message}
            {message.stale && (
              <Button variant="secondary" icon={RefreshCw} onClick={onReload}>
                Reload
              </Button>
            )}
          </span>
        </Alert>
      )}
      {day.state === 'EXCUSED' && (
        <Alert tone="info">
          This day is excused ({excuseLabel(day.excuse.reasonCode)}). A report is not needed, but you can still write
          one.
        </Alert>
      )}
      {['NON_WORKING', 'NOT_REQUIRED'].includes(day.state) && (
        <Alert tone="info">A report is optional for this day.</Alert>
      )}
      {submitted && (
        <Alert tone={report.isLate ? 'warning' : 'success'}>
          Submitted {formatDateTime(report.firstSubmittedAt)}
          {report.isLate ? ' (late)' : ''}
          {report.submittedAt !== report.firstSubmittedAt ? `, last changed ${formatDateTime(report.submittedAt)}` : ''}
          .{' '}
          {day.can.edit
            ? `You can still change it until the end of ${endOfDayLabel(day.editUntil)}.`
            : 'The time to change it has ended; ask an Admin if it needs a correction.'}{' '}
          <Link to={`/daily-updates/${report.id}`} className="font-medium text-primary hover:underline">
            View report and changes
          </Link>
        </Alert>
      )}
      {late && day.state !== 'NON_WORKING' && (
        <Alert tone="warning">
          The deadline for this day was {formatDateTime(day.cutoffAt)}. Submitting now marks the report as late.
        </Alert>
      )}

      {!day.can.edit ? (
        <Panel title="Report">
          <ReportContent content={report} />
        </Panel>
      ) : (
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            // After submission the main button saves changes; it never submits again.
            run(submitted ? 'save' : 'submit');
          }}
          className="flex flex-col gap-4"
        >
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
                : `${form.entries.length} ${form.entries.length === 1 ? 'entry' : 'entries'}${totalMinutes ? ` · ${formatMinutes(totalMinutes)}` : ''}`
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
                      tasks={tasks ?? []}
                      projects={projects ?? []}
                      requireMinutes={day.policy.requireMinutes}
                      errors={errors}
                      onChange={(changes) => setEntry(index, changes)}
                      onRemove={() =>
                        setForm((prev) => ({ ...prev, entries: prev.entries.filter((_, i) => i !== index) }))
                      }
                    />
                  ))}
                  <div>
                    <Button
                      variant="secondary"
                      icon={Plus}
                      disabled={form.entries.length >= MAX_ENTRIES}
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
            <div className="grid gap-4 sm:grid-cols-2">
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

          {submitted && (
            <TextField
              label="Why are you changing it? (optional)"
              value={form.changeReason}
              onChange={set('changeReason')}
              maxLength={500}
              hint="Saved with this change in the report's history."
            />
          )}

          <div className="flex flex-wrap gap-2">
            {submitted ? (
              <Button type="submit" icon={Save} loading={busy === 'save'} disabled={busy !== null}>
                Save changes
              </Button>
            ) : (
              <>
                <Button type="submit" icon={Send} loading={busy === 'submit'} disabled={busy !== null}>
                  Submit report
                </Button>
                <Button
                  variant="secondary"
                  icon={Save}
                  loading={busy === 'draft'}
                  disabled={busy !== null}
                  onClick={() => run('draft')}
                >
                  Save draft
                </Button>
              </>
            )}
          </div>
        </form>
      )}
    </div>
  );
}

function EntryEditor({ index, entry, tasks, projects, requireMinutes, errors, onChange, onRemove }) {
  const error = (name) => errors[`entries.${index}.${name}`];
  const taskOptions = tasks.map((t) => ({
    value: String(t.id),
    label: `${t.taskNo} · ${t.title}${t.status === 'COMPLETED' ? ' (completed)' : ''}`,
  }));
  // A task picked earlier that is no longer in the short list (e.g. completed long ago) stays selectable.
  if (entry.taskId && !taskOptions.some((o) => o.value === entry.taskId)) {
    taskOptions.unshift({ value: entry.taskId, label: `Task ${entry.taskId}` });
  }
  const projectOptions = projects.map((p) => ({ value: String(p.id), label: `${p.projectCode} · ${p.name}` }));

  return (
    <Panel bodyClassName="p-3">
      <div className="grid gap-3 sm:grid-cols-[12rem_1fr_auto]">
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
            placeholder={taskOptions.length ? 'Choose a task…' : 'No tasks assigned to you'}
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
        <div className="flex items-end">
          <Button variant="ghost" icon={Trash2} iconOnly label={`Remove entry ${index + 1}`} onClick={onRemove} />
        </div>
        <TextAreaField
          label="What did you do?"
          value={entry.description}
          onChange={(e) => onChange({ description: e.target.value })}
          error={error('description')}
          maxLength={5000}
          rows={2}
          className="sm:col-span-3"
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
          className="sm:col-span-2"
        />
      </div>
    </Panel>
  );
}
