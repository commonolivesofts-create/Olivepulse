import { useCallback, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Fingerprint, History, Pencil, Plus, Save, Timer, Trash2 } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { BackLink } from '../../components/ui/BackLink.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Checkbox } from '../../components/ui/Checkbox.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { DetailList, Panel } from '../../components/ui/Panel.jsx';
import { SelectField } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { TextAreaField } from '../../components/ui/TextAreaField.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDate, formatDateTime } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import { AttendanceStatusBadge } from './AttendanceBadges.jsx';
import { fetchAttendanceDay, saveDayPunches } from './hrmsApi.js';
import { ATTENDANCE_STATUS, DAY_TYPES, formatMinutes, timeIn } from './hrmsLabels.js';

const ACTIONS = {
  CREATE: 'Entered',
  CORRECT: 'Corrected',
  RECALCULATE: 'Recalculated',
  LOCK: 'Locked',
  REOPEN: 'Reopened',
};
const SOURCES = { MANUAL: 'Manual', IMPORT: 'Excel import', BIOMETRIC: 'Device' };

/** /hrms/attendance/day — one person's day: result, punches, history and (Manage Attendance) correction. */
export function AttendanceDayPage() {
  const [params] = useSearchParams();
  const entityId = params.get('entityId');
  const employeeId = params.get('employeeId');
  const date = params.get('date');
  const { me, hasPermission } = useAuth();
  const load = useCallback(
    (signal) => fetchAttendanceDay({ entityId, employeeId, date }, signal),
    [entityId, employeeId, date],
  );
  const { data, error, loading, reload } = useApiData(load);
  const [editing, setEditing] = useState(false);
  const [flash, setFlash] = useState(null);
  useDocumentTitle(data ? `${data.employee.displayName} · ${formatDate(date)}` : 'Attendance day');
  const isSelf = Number(employeeId) === Number(me.employee.id);
  const back =
    isSelf && !hasPermission('attendance.view_team')
      ? { to: '/hrms/my-attendance', label: 'My attendance' }
      : { to: `/hrms/attendance?date=${date}`, label: 'Attendance' };

  return (
    <>
      <BackLink to={back.to}>{back.label}</BackLink>
      {loading && !data && <Spinner />}
      {error && <Alert tone="error">{error.message}</Alert>}
      {data && (
        <>
          <PageHeader
            eyebrow={`${data.entity.name} · ${formatDate(date)}`}
            title={data.employee.displayName}
            actions={
              hasPermission('attendance.manage') &&
              !editing && (
                <Button icon={Pencil} onClick={() => setEditing(true)}>
                  {data.punches.some((p) => !p.voided) ? 'Edit punches' : 'Enter attendance'}
                </Button>
              )
            }
          />
          {flash && (
            <Alert tone={flash.tone} className="mb-4">
              {flash.message}
            </Alert>
          )}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {editing && (
              <PunchEditor
                data={data}
                className="lg:col-span-2"
                onCancel={() => setEditing(false)}
                onSaved={(message) => {
                  setEditing(false);
                  setFlash({ tone: 'success', message });
                  reload();
                }}
              />
            )}
            <ResultPanel data={data} />
            <PunchesPanel data={data} />
            <HistoryPanel data={data} className="lg:col-span-2" />
          </div>
        </>
      )}
    </>
  );
}

function ResultPanel({ data }) {
  const { day, schedule, entity, date } = data;
  const tz = entity.timezone;
  return (
    <Panel title="Result" icon={Timer} actions={<AttendanceStatusBadge day={day} dayType={schedule.dayType} />}>
      {!day && (
        <p className="mb-3 text-ink-muted">
          {schedule.dayType === 'WORKDAY'
            ? 'Not calculated yet. It is calculated when attendance is entered, or with Calculate on the Attendance page.'
            : `${DAY_TYPES[schedule.dayType]?.label ?? schedule.dayType}: nothing to calculate unless attendance is entered.`}
        </p>
      )}
      {day?.reviewReason && (
        <Alert tone="warning" className="mb-3">
          {day.reviewReason}
        </Alert>
      )}
      <DetailList
        items={[
          {
            label: 'Shift',
            value: schedule.timing
              ? `${schedule.shift.code} ${schedule.timing.start}–${schedule.timing.end}${schedule.timing.overnight ? ' (next day)' : ''}`
              : (DAY_TYPES[schedule.dayType]?.label ?? '—'),
          },
          { label: 'In', value: timeIn(day?.effectiveInAt, tz, date) },
          { label: 'Out', value: timeIn(day?.effectiveOutAt, tz, date) },
          { label: 'Worked', value: day ? formatMinutes(day.workedMinutes) : '—' },
          { label: 'Break deducted', value: day ? formatMinutes(day.breakMinutes) : '—' },
          { label: 'Expected', value: day ? formatMinutes(day.expectedMinutes) : '—' },
          { label: 'Short', value: day ? formatMinutes(day.shortMinutes) : '—' },
          {
            label: 'Late (counts)',
            value: day ? `${day.lateMinutes} min (${day.lateApplicableMinutes})` : '—',
          },
          {
            label: 'Early (counts)',
            value: day ? `${day.earlyMinutes} min (${day.earlyApplicableMinutes})` : '—',
          },
          { label: 'Payable', value: day ? `${day.payableUnits} day` : '—' },
          { label: 'Policy', value: day?.ruleSnapshot?.policy?.name ?? '—' },
          {
            label: 'Leave',
            value: day?.ruleSnapshot?.leave
              ? `${day.ruleSnapshot.leave.units >= 1 ? 'Full day' : day.ruleSnapshot.leave.part === 'FIRST_HALF' ? 'First half' : 'Second half'} · ${day.ruleSnapshot.leave.paidUnits > 0 ? 'paid' : 'unpaid'} · ${day.ruleSnapshot.leave.requestNo}`
              : '—',
          },
          { label: 'Calculated', value: day ? formatDateTime(day.calculatedAt) : '—' },
        ]}
      />
    </Panel>
  );
}

function PunchesPanel({ data }) {
  const tz = data.entity.timezone;
  return (
    <Panel title="Punches" description="Voided punches stay visible with the reason." icon={Fingerprint}>
      {data.punches.length === 0 ? (
        <p className="text-ink-muted">No punches for this day.</p>
      ) : (
        <ul className="divide-y divide-line">
          {data.punches.map((p) => (
            <li key={p.id} className="flex flex-col gap-1 py-2 first:pt-0 last:pb-0">
              <span className="flex flex-wrap items-center gap-2">
                <span className={`font-mono text-ink tabular-nums ${p.voided ? 'text-ink-muted line-through' : ''}`}>
                  {timeIn(p.at, tz, data.date)}
                </span>
                <Badge tone={p.type === 'IN' ? 'success' : p.type === 'OUT' ? 'primary' : 'neutral'}>{p.type}</Badge>
                <Badge>{SOURCES[p.source] ?? p.source}</Badge>
                {p.voided && <Badge tone="warning">Voided</Badge>}
              </span>
              <span className="text-caption text-ink-muted">
                Added by {p.createdBy ?? 'the system'} · {formatDateTime(p.createdAt)}
                {p.voided && ` · voided by ${p.voidedBy ?? '—'}: ${p.voidReason}`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function HistoryPanel({ data, className }) {
  return (
    <Panel
      title="Change history"
      description="Every entry, correction and recalculation."
      icon={History}
      className={className}
    >
      {data.revisions.length === 0 ? (
        <p className="text-ink-muted">No changes yet.</p>
      ) : (
        <ol className="divide-y divide-line">
          {data.revisions.map((r) => {
            const was = r.before ? (ATTENDANCE_STATUS[r.before.statusCode]?.label ?? r.before.statusCode) : null;
            const now = ATTENDANCE_STATUS[r.after.statusCode]?.label ?? r.after.statusCode;
            return (
              <li key={r.id} className="flex flex-col gap-1 py-2 first:pt-0 last:pb-0">
                <span className="flex flex-wrap items-center gap-2 text-ink">
                  <Badge>{ACTIONS[r.action] ?? r.action}</Badge>
                  <span>{was ? `${was} → ${now}` : now}</span>
                  {r.before && r.before.workedMinutes !== r.after.workedMinutes && (
                    <span className="text-small text-ink-muted">
                      worked {formatMinutes(r.before.workedMinutes)} → {formatMinutes(r.after.workedMinutes)}
                    </span>
                  )}
                </span>
                <span className="text-caption text-ink-muted">
                  {r.actor ?? 'System'} · {formatDateTime(r.createdAt)}
                  {r.reason && ` · “${r.reason}”`}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </Panel>
  );
}

/** Wall-clock time of an instant in the entity zone, and whether it falls on the next day. */
const toLocal = (iso, tz, date) => {
  const shown = timeIn(iso, tz, date);
  return { time: shown.slice(0, 5), nextDay: shown.endsWith('+1') };
};

function PunchEditor({ data, className, onCancel, onSaved }) {
  const tz = data.entity.timezone;
  const current = data.punches
    .filter((p) => !p.voided)
    .map((p) => ({ ...toLocal(p.at, tz, data.date), type: p.type === 'UNKNOWN' ? 'IN' : p.type }));
  const [punches, setPunches] = useState(
    current.length > 0
      ? current
      : [
          { time: data.schedule.timing?.start ?? '09:00', nextDay: false, type: 'IN' },
          {
            time: data.schedule.timing?.end ?? '17:00',
            nextDay: Boolean(data.schedule.timing?.overnight),
            type: 'OUT',
          },
        ],
  );
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const setPunch = (i, changes) => setPunches((list) => list.map((p, n) => (n === i ? { ...p, ...changes } : p)));

  const save = async () => {
    if (reason.trim().length < 3) {
      setErrors({ reason: 'Give the reason for the change.' });
      return;
    }
    setSaving(true);
    setErrors({});
    setFormError(null);
    try {
      const { message } = await saveDayPunches({
        entityId: Number(data.entity.id),
        employeeId: Number(data.employee.id),
        date: data.date,
        punches: punches.filter((p) => p.time),
        reason,
      });
      onSaved(message);
    } catch (err) {
      setErrors(err.fieldErrors ?? {});
      setFormError(err.message);
      setSaving(false);
    }
  };

  return (
    <Panel
      title="Manage attendance"
      description="Set the punches of this day. The current ones are voided (kept with your reason), the new ones are saved as manual and the day is recalculated."
      icon={Pencil}
      className={className}
    >
      <div className="flex flex-col gap-3">
        {formError && <Alert tone="error">{formError}</Alert>}
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-small font-medium text-ink">Punches</legend>
          {punches.length === 0 && <p className="text-small text-ink-muted">No punches: the day becomes absent.</p>}
          {punches.map((p, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2">
              <TextField
                label={`Punch ${i + 1} time`}
                hideLabel
                type="time"
                value={p.time}
                onChange={(e) => setPunch(i, { time: e.target.value })}
              />
              <SelectField
                label={`Punch ${i + 1} type`}
                hideLabel
                value={p.type}
                onChange={(e) => setPunch(i, { type: e.target.value })}
                options={[
                  { value: 'IN', label: 'IN' },
                  { value: 'OUT', label: 'OUT' },
                ]}
              />
              <Checkbox label="Next day" checked={p.nextDay} onChange={(nextDay) => setPunch(i, { nextDay })} />
              <Button
                variant="ghost"
                icon={Trash2}
                iconOnly
                label={`Remove punch ${i + 1}`}
                onClick={() => setPunches((list) => list.filter((_, n) => n !== i))}
              />
            </div>
          ))}
          <div>
            <Button
              variant="secondary"
              icon={Plus}
              onClick={() =>
                setPunches((list) => [...list, { time: '', nextDay: false, type: list.length % 2 ? 'OUT' : 'IN' }])
              }
              disabled={punches.length >= 20}
            >
              Add punch
            </Button>
          </div>
        </fieldset>
        <TextAreaField
          label="Reason (required)"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          error={errors.reason}
          maxLength={500}
          hint="Shown in the history and the audit log, e.g. “Device was down; times from the gate register”."
        />
        <div className="flex flex-wrap gap-2">
          <Button icon={Save} onClick={save} loading={saving}>
            Save and recalculate
          </Button>
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </div>
    </Panel>
  );
}
