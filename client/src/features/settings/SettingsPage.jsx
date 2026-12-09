import { useCallback, useState } from 'react';
import {
  CalendarCog,
  ClipboardCheck,
  Mail,
  Plus,
  Save,
  SlidersHorizontal,
  Trash2,
} from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { LinkButton } from '../../components/ui/LinkButton.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { RangeField } from '../../components/ui/RangeField.jsx';
import { SettingsLayout, SettingsSection } from '../../components/ui/SettingsLayout.jsx';
import { Switch } from '../../components/ui/Switch.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { useAuth } from '../auth/authContext.js';
import { fetchAudit } from '../audit/auditApi.js';
import { LATEST, RecordHistory } from '../audit/RecordHistory.jsx';
import { fetchReportingPolicy, saveReportingPolicy } from '../dailyReports/dailyReportsApi.js';
import { fetchTaskSettings, saveTaskSettings } from '../tasks/tasksApi.js';
import { fetchReportSettings, saveReportSettings } from '../reports/reportsApi.js';

const loadPolicy = (signal) => fetchReportingPolicy(signal);
const loadTaskSettings = (signal) => fetchTaskSettings(signal);
const loadReportSettings = (signal) => fetchReportSettings(signal);
const loadHistory = (signal) =>
  fetchAudit({ resourceType: 'setting', resourceId: 'reporting_policy', limit: LATEST }, signal);

/** /admin/settings — the daily reporting policy (DAY-001, decision D-46) and task approval (D-129). */
export function SettingsPage() {
  useDocumentTitle('Settings');
  const { hasPermission } = useAuth();
  const { data: policy, error, loading, setData } = useApiData(loadPolicy);
  const [historyVersion, setHistoryVersion] = useState(0);

  return (
    <>
      <PageHeader
        title="Settings"
        description="Company-wide rules for daily updates, tasks and reports."
        actions={
          hasPermission('work_calendar.configure') && (
            <LinkButton to="/admin/work-calendar" icon={CalendarCog}>
              Work calendar
            </LinkButton>
          )
        }
      />
      {loading && !policy && <Spinner />}
      {error && <Alert tone="error">{error.message}</Alert>}
      {policy && (
        <SettingsLayout
          sections={[
            { id: 'daily-updates', label: 'Daily updates', icon: 'edit_note' },
            { id: 'tasks', label: 'Tasks', icon: 'task_alt' },
            { id: 'reports', label: 'Reports', icon: 'mail' },
            ...(hasPermission('audit.view') ? [{ id: 'history', label: 'History', icon: 'history' }] : []),
          ]}
        >
          <PolicyForm
            policy={policy}
            canEdit={hasPermission('settings.configure')}
            onSaved={(data) => {
              setData(data);
              setHistoryVersion((v) => v + 1);
            }}
          />
          <TaskSettingsForm canEdit={hasPermission('settings.configure')} />
          <ReportSettingsForm canEdit={hasPermission('settings.configure')} />
          {hasPermission('audit.view') && (
            <div id="history" tabIndex={-1} className="scroll-mt-[130px] outline-none">
              <RecordHistory
                key={historyVersion}
                load={loadHistory}
                fullHistoryTo="/admin/audit?resourceType=setting&resourceId=reporting_policy"
              />
            </div>
          )}
        </SettingsLayout>
      )}
    </>
  );
}

function PolicyForm({ policy, canEdit, onSaved }) {
  const initial = useCallback(
    () => ({
      defaultRequired: String(policy.defaultRequired),
      cutoffTime: policy.cutoffTime ?? '',
      graceMinutes: String(policy.graceMinutes),
      editWindowWorkingDays: String(policy.editWindowWorkingDays),
      requireMinutes: String(policy.requireMinutes),
      autofillTime: policy.autofillTime ?? '19:30',
      autoSubmitEnabled: String(policy.autoSubmitEnabled ?? true),
      workdayHours: String((policy.workdayMinutes ?? 480) / 60),
    }),
    [policy],
  );
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState({});
  const [flash, setFlash] = useState(null);
  const [saving, setSaving] = useState(false);
  const set = (field) => (e) => setValues((prev) => ({ ...prev, [field]: e.target.value }));
  const toggle = (field) => (on) => setValues((prev) => ({ ...prev, [field]: String(on) }));

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    setErrors({});
    setFlash(null);
    try {
      const { data, message } = await saveReportingPolicy({
        defaultRequired: values.defaultRequired === 'true',
        cutoffTime: values.cutoffTime,
        graceMinutes: Number(values.graceMinutes),
        editWindowWorkingDays: Number(values.editWindowWorkingDays),
        requireMinutes: values.requireMinutes === 'true',
        autofillTime: values.autofillTime,
        autoSubmitEnabled: values.autoSubmitEnabled === 'true',
        workdayMinutes: Math.round(Number(values.workdayHours) * 60),
      });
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
      <SettingsSection id="daily-updates" title="Daily reporting policy" icon={SlidersHorizontal}>
        <div className="flex flex-col gap-4">
          {flash && <Alert tone={flash.tone}>{flash.message}</Alert>}
          <div className="flex flex-col gap-3.5">
            <Switch
              label="Employees must report by default"
              description="Each employee can still be set to Required or Exempt."
              checked={values.defaultRequired === 'true'}
              onChange={toggle('defaultRequired')}
              disabled={!canEdit}
            />
            <Switch
              label="Time spent on each entry is required"
              checked={values.requireMinutes === 'true'}
              onChange={toggle('requireMinutes')}
              disabled={!canEdit}
            />
            <Switch
              label="Submit filled reports automatically at the deadline"
              description="Empty reports are not submitted: the day stays Missing."
              checked={values.autoSubmitEnabled === 'true'}
              onChange={toggle('autoSubmitEnabled')}
              disabled={!canEdit}
            />
          </div>
          <div className="grid grid-cols-1 gap-x-4 gap-y-3 border-t border-line pt-4 @lg:grid-cols-2 @3xl:grid-cols-3">
            <TextField
              label="Daily deadline (optional)"
              type="time"
              value={values.cutoffTime}
              onChange={set('cutoffTime')}
              error={errors.cutoffTime}
              disabled={!canEdit}
              hint="In the company time zone. Empty = end of the day, and no reminders."
            />
            <RangeField
              label="Grace period"
              value={values.graceMinutes}
              onChange={set('graceMinutes')}
              error={errors.graceMinutes}
              disabled={!canEdit}
              max={120}
              step={5}
              hint="Reports are late only after the deadline plus this time."
            />
            <TextField
              label="Edit window in working days"
              type="number"
              inputMode="numeric"
              min={0}
              max={10}
              value={values.editWindowWorkingDays}
              onChange={set('editWindowWorkingDays')}
              error={errors.editWindowWorkingDays}
              disabled={!canEdit}
              hint="1 = people can change a submitted report until the end of the next working day."
            />
            <TextField
              label="Auto-fill reports from tasks at"
              type="time"
              value={values.autofillTime}
              onChange={set('autofillTime')}
              error={errors.autofillTime}
              disabled={!canEdit}
              hint="Must be before the deadline. Needs a deadline to run."
            />
            <TextField
              label="Normal workday in hours"
              type="number"
              inputMode="decimal"
              min={1}
              max={16}
              step={0.5}
              value={values.workdayHours}
              onChange={set('workdayHours')}
              error={errors.workdayMinutes}
              disabled={!canEdit}
              hint="Auto-filled tasks without an estimate or earlier time share these hours."
            />
          </div>
          {canEdit && (
            <div>
              <Button type="submit" icon={Save} loading={saving}>
                Save policy
              </Button>
            </div>
          )}
        </div>
      </SettingsSection>
    </form>
  );
}

/**
 * D-129, D-132: "Tasks created by Employees need approval" — on: Employees see "Assigned by" (Self by default); off: the
 * field is hidden and every Employee task is Self. Switching it off does not touch tasks already waiting.
 */
function TaskSettingsForm({ canEdit }) {
  const { data: settings, error, setData } = useApiData(loadTaskSettings);
  const [value, setValue] = useState(null);
  const [flash, setFlash] = useState(null);
  const [saving, setSaving] = useState(false);
  const current = value ?? (settings ? String(settings.employeeTasksNeedApproval) : '');

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    setFlash(null);
    try {
      const { data, message } = await saveTaskSettings({ employeeTasksNeedApproval: current === 'true' });
      setData(data);
      setValue(null);
      setFlash({ tone: 'success', message });
    } catch (err) {
      setFlash({ tone: 'error', message: err.message });
    }
    setSaving(false);
  };

  return (
    <form onSubmit={save} noValidate>
      <SettingsSection id="tasks" title="Tasks" icon={ClipboardCheck}>
        <div className="flex flex-col gap-4">
          {(flash || error) && <Alert tone={flash?.tone ?? 'error'}>{flash?.message ?? error.message}</Alert>}
          {!settings && !error && <Spinner />}
          {settings && (
            <Switch
              label="Tasks created by Employees need approval"
              checked={current === 'true'}
              onChange={(on) => setValue(String(on))}
              disabled={!canEdit}
              description="On: Employees see Assigned by on New task, with Self (no approval needed) chosen. If they choose a manager or a project Lead instead, the task waits for that person's approval. Off: the field is hidden and every Employee task starts at once. Tasks already waiting still need a decision."
            />
          )}
          {canEdit && settings && (
            <div>
              <Button type="submit" icon={Save} loading={saving}>
                Save task settings
              </Button>
            </div>
          )}
        </div>
      </SettingsSection>
    </form>
  );
}

/**
 * D-135: whom "Email report" offers (name and address), and which domains "Other…" accepts. The list starts empty.
 */
function ReportSettingsForm({ canEdit }) {
  const { data: settings, error, setData } = useApiData(loadReportSettings);
  const [draft, setDraft] = useState(null);
  const [flash, setFlash] = useState(null);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const values = draft ?? {
    recipients: settings?.emailRecipients ?? [],
    domains: (settings?.allowedDomains ?? []).join(', '),
  };
  const change = (next) => setDraft({ ...values, ...next });
  const setPerson = (index, field, value) =>
    change({ recipients: values.recipients.map((p, i) => (i === index ? { ...p, [field]: value } : p)) });

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    setFlash(null);
    setErrors({});
    try {
      const { data, message } = await saveReportSettings({
        emailRecipients: values.recipients.map((p) => ({ name: p.name.trim(), email: p.email.trim() })),
        allowedDomains: values.domains
          .split(',')
          .map((d) => d.trim().replace(/^@/, ''))
          .filter(Boolean),
      });
      setData(data);
      setDraft(null);
      setFlash({ tone: 'success', message });
    } catch (err) {
      setErrors(err.fieldErrors ?? {});
      setFlash({ tone: 'error', message: err.message });
    }
    setSaving(false);
  };

  return (
    <form onSubmit={save} noValidate>
      <SettingsSection
        id="reports"
        title="Reports"
        description="Who “Email report” can send to. People with the right to download reports see the button."
        icon={Mail}
      >
        <div className="flex flex-col gap-4">
          {(flash || error) && <Alert tone={flash?.tone ?? 'error'}>{flash?.message ?? error.message}</Alert>}
          {!settings && !error && <Spinner />}
          {settings && (
            <>
              <fieldset className="flex flex-col gap-3">
                <legend className="mb-2 text-small font-semibold text-ink">People in the “Send to” list</legend>
                {values.recipients.length === 0 && (
                  <p className="text-small text-ink-muted">Nobody yet: people can only use “Other…”.</p>
                )}
                {values.recipients.map((person, index) => (
                  <div key={index} className="grid grid-cols-1 items-end gap-2 sm:grid-cols-[1fr_1.4fr_auto]">
                    <TextField
                      label={`Name ${index + 1}`}
                      value={person.name}
                      onChange={(e) => setPerson(index, 'name', e.target.value)}
                      error={errors[`emailRecipients.${index}.name`]}
                      maxLength={100}
                      disabled={!canEdit}
                    />
                    <TextField
                      label={`Email ${index + 1}`}
                      type="email"
                      value={person.email}
                      onChange={(e) => setPerson(index, 'email', e.target.value)}
                      error={errors[`emailRecipients.${index}.email`]}
                      maxLength={254}
                      disabled={!canEdit}
                    />
                    {canEdit && (
                      <Button
                        variant="ghost"
                        icon={Trash2}
                        iconOnly
                        label={`Remove ${person.name || `person ${index + 1}`}`}
                        onClick={() => change({ recipients: values.recipients.filter((_, i) => i !== index) })}
                      />
                    )}
                  </div>
                ))}
                {errors.emailRecipients && <Alert tone="error">{errors.emailRecipients}</Alert>}
                {canEdit && values.recipients.length < 20 && (
                  <div>
                    <Button
                      variant="secondary"
                      icon={Plus}
                      onClick={() => change({ recipients: [...values.recipients, { name: '', email: '' }] })}
                    >
                      Add a person
                    </Button>
                  </div>
                )}
              </fieldset>
              <TextField
                label="Domains allowed for “Other…”"
                value={values.domains}
                onChange={(e) => change({ domains: e.target.value })}
                error={errors.allowedDomains ?? errors['allowedDomains.0']}
                disabled={!canEdit}
                hint="For example olivesofts.com. Several: separate them with commas. Empty: only the people above."
                className="max-w-md"
              />
              {canEdit && (
                <div>
                  <Button type="submit" icon={Save} loading={saving}>
                    Save report settings
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      </SettingsSection>
    </form>
  );
}
