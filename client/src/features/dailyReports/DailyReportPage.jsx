import { useCallback, useState } from 'react';
import { Link, useParams } from 'react-router';
import { CalendarCog, RefreshCw, Save, Send } from 'lucide-react';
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
import { fetchTaskProjectOptions } from '../tasks/tasksApi.js';
import { DailyUpdatesTabs, DayStateBadge, ReportContent } from './DailyReportParts.jsx';
import { ReportFields } from './ReportForm.jsx';
import { contentFrom, formFrom } from './reportFormState.js';
import { dayOffLabel, endOfDayLabel, excuseLabel } from './dailyReportLabels.js';
import { fetchMyDay, fetchReportTaskOptions, saveMyDay, submitMyDay } from './dailyReportsApi.js';

const loadTasks = (signal) => fetchReportTaskOptions(signal);
const loadProjects = (signal) => fetchTaskProjectOptions(signal);
/** /daily-updates/today and /daily-updates/day/:date (DAY-004 … DAY-006). Remounts for each date. */
export function DailyReportPage() {
  const { date = 'today' } = useParams();
  return <DailyReport key={date} dateParam={date} />;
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

  const run = async (kind) => {
    setBusy(kind);
    setErrors({});
    setFlash(null);
    try {
      const action = kind === 'submit' ? submitMyDay : saveMyDay;
      const body = {
        ...contentFrom(form),
        updatedAt: report?.updatedAt ?? null,
        changeReason: submitted ? form.changeReason : undefined,
      };
      const { data, message } = await action(day.date, body);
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

  return (
    <div className="flex max-w-4xl flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-heading text-headline font-semibold text-ink">{title}</h2>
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
          <ReportFields
            form={form}
            setForm={setForm}
            errors={errors}
            tasks={tasks ?? []}
            projects={projects ?? []}
            requireMinutes={day.policy.requireMinutes}
          />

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
