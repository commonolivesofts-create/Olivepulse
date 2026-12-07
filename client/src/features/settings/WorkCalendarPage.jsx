import { useState } from 'react';
import { CalendarCog, CalendarPlus, PartyPopper, Save, Trash2 } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Checkbox } from '../../components/ui/Checkbox.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { SelectField } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { FieldError, TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDate } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import { fetchAudit } from '../audit/auditApi.js';
import { LATEST, RecordHistory } from '../audit/RecordHistory.jsx';
import { WEEKDAYS } from '../dailyReports/dailyReportLabels.js';
import { addHoliday, fetchWorkCalendar, removeHoliday, saveWorkCalendar } from '../dailyReports/dailyReportsApi.js';

const loadCalendar = (signal) => fetchWorkCalendar(signal);
const loadHistory = (signal) =>
  fetchAudit({ resourceType: 'setting', resourceId: 'work_calendar', limit: LATEST }, signal);
const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const ZONES = (() => {
  const list = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [browserZone];
  return [...new Set(['UTC', ...list])].map((zone) => ({ value: zone, label: zone.replaceAll('_', ' ') }));
})();
const localToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** /admin/work-calendar — the company calendar (decisions D-1, D-44, D-45). */
export function WorkCalendarPage() {
  useDocumentTitle('Work calendar');
  const { hasPermission } = useAuth();
  const { data: calendar, error, loading, setData } = useApiData(loadCalendar);
  const [historyVersion, setHistoryVersion] = useState(0);
  const saved = (data) => {
    setData(data);
    setHistoryVersion((v) => v + 1);
  };

  return (
    <>
      <PageHeader title="Work calendar" description="One company calendar: time zone, working days and holidays." />
      {loading && calendar === null && !error && <Spinner />}
      {error && <Alert tone="error">{error.message}</Alert>}
      {!loading && !error && (
        <div className="op-page">
          {!calendar && (
            <Alert tone="info" title="Set up the calendar to start daily reporting">
              Choose the company time zone, the working days and the date from which reports are expected.
            </Alert>
          )}
          <CalendarForm calendar={calendar} onSaved={saved} />
          {calendar && <Holidays calendar={calendar} onSaved={saved} />}
          {calendar && hasPermission('audit.view') && (
            <RecordHistory
              key={historyVersion}
              load={loadHistory}
              fullHistoryTo="/admin/audit?resourceType=setting&resourceId=work_calendar"
            />
          )}
        </div>
      )}
    </>
  );
}

function CalendarForm({ calendar, onSaved }) {
  const [timezone, setTimezone] = useState(calendar?.timezone ?? browserZone ?? 'UTC');
  const [weekdays, setWeekdays] = useState(new Set(calendar?.workingWeekdays ?? [1, 2, 3, 4, 5]));
  const [activeFrom, setActiveFrom] = useState(calendar?.activeFrom ?? localToday());
  const [errors, setErrors] = useState({});
  const [flash, setFlash] = useState(null);
  const [saving, setSaving] = useState(false);

  const toggle = (day, on) =>
    setWeekdays((prev) => {
      const next = new Set(prev);
      if (on) next.add(day);
      else next.delete(day);
      return next;
    });

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    setErrors({});
    setFlash(null);
    try {
      const { data, message } = await saveWorkCalendar({ timezone, workingWeekdays: [...weekdays], activeFrom });
      onSaved(data);
      setFlash({ tone: 'success', message });
    } catch (err) {
      setErrors(err.fieldErrors ?? {});
      setFlash({ tone: 'error', message: err.message });
    }
    setSaving(false);
  };

  return (
    <form onSubmit={save} noValidate>
      <Panel title="Time zone and working days" icon={CalendarCog}>
        <div className="flex flex-col gap-4">
          {flash && <Alert tone={flash.tone}>{flash.message}</Alert>}
          <div className="op-fields grid grid-cols-1 gap-x-4 gap-y-3 @lg:grid-cols-2 @3xl:grid-cols-3 @5xl:grid-cols-4">
            <SelectField
              label="Company time zone"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              options={ZONES}
              error={errors.timezone}
              hint="Work dates and the daily deadline use this time zone."
            />
            <TextField
              label="Reports are expected from"
              type="date"
              value={activeFrom}
              onChange={(e) => setActiveFrom(e.target.value)}
              error={errors.activeFrom}
              hint="No report is missing before this date."
            />
          </div>
          <fieldset>
            <legend className="mb-2 text-small font-medium text-ink">Working days</legend>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {WEEKDAYS.map((day) => (
                <Checkbox
                  key={day.value}
                  label={day.label}
                  checked={weekdays.has(day.value)}
                  onChange={(on) => toggle(day.value, on)}
                />
              ))}
            </div>
            {errors.workingWeekdays && <FieldError>{errors.workingWeekdays}</FieldError>}
          </fieldset>
          {calendar && (
            <p className="text-small text-ink-muted">
              Changes apply to today and the days ahead. Finished days are saved and keep their result; to apply a
              change to them, use Finished days → Recalculate these dates.
            </p>
          )}
          <div>
            <Button type="submit" icon={Save} loading={saving}>
              {calendar ? 'Save calendar' : 'Set up calendar'}
            </Button>
          </div>
        </div>
      </Panel>
    </form>
  );
}

function Holidays({ calendar, onSaved }) {
  const [values, setValues] = useState({ date: '', name: '', isWorkingOverride: false });
  const [errors, setErrors] = useState({});
  const [flash, setFlash] = useState(null);
  const [busy, setBusy] = useState(null);

  const run = async (key, action) => {
    setBusy(key);
    setErrors({});
    setFlash(null);
    try {
      const { data, message } = await action();
      onSaved(data);
      setFlash({ tone: 'success', message });
      if (key === 'add') setValues({ date: '', name: '', isWorkingOverride: false });
    } catch (err) {
      setErrors(err.fieldErrors ?? {});
      setFlash({ tone: 'error', message: err.message });
    }
    setBusy(null);
  };

  return (
    <Panel title="Holidays and special days" description={`${calendar.holidays.length} in the list`} icon={PartyPopper}>
      <div className="flex flex-col gap-4">
        {flash && <Alert tone={flash.tone}>{flash.message}</Alert>}
        {calendar.holidays.length === 0 ? (
          <p className="text-ink-muted">No holidays yet.</p>
        ) : (
          <ul className="divide-y divide-line">
            {calendar.holidays.map((holiday) => (
              <li key={holiday.id} className="flex flex-wrap items-center gap-3 py-2 first:pt-0">
                <span className="w-32 shrink-0 font-medium text-ink">{formatDate(holiday.date)}</span>
                <span className="min-w-0 flex-1 text-ink">{holiday.name}</span>
                {holiday.isWorkingOverride && <Badge tone="info">Working day</Badge>}
                <Button
                  variant="ghost"
                  icon={Trash2}
                  iconOnly
                  label={`Remove ${holiday.name}`}
                  loading={busy === `remove-${holiday.id}`}
                  onClick={() => run(`remove-${holiday.id}`, () => removeHoliday(holiday.id))}
                />
              </li>
            ))}
          </ul>
        )}
        <form
          noValidate
          className="grid gap-3 border-t border-line pt-4 sm:grid-cols-[10rem_1fr]"
          onSubmit={(event) => {
            event.preventDefault();
            run('add', () => addHoliday(values));
          }}
        >
          <TextField
            label="Date"
            type="date"
            value={values.date}
            onChange={(e) => setValues((prev) => ({ ...prev, date: e.target.value }))}
            error={errors.date}
          />
          <TextField
            label="Name"
            value={values.name}
            onChange={(e) => setValues((prev) => ({ ...prev, name: e.target.value }))}
            error={errors.name}
            maxLength={100}
          />
          <div className="col-span-full">
            <Checkbox
              label="This is a working day (for example a make-up Saturday)"
              checked={values.isWorkingOverride}
              onChange={(isWorkingOverride) => setValues((prev) => ({ ...prev, isWorkingOverride }))}
            />
          </div>
          <div className="col-span-full">
            <Button type="submit" variant="secondary" icon={CalendarPlus} loading={busy === 'add'}>
              Add to the list
            </Button>
          </div>
        </form>
      </div>
    </Panel>
  );
}
