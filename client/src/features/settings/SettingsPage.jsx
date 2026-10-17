import { useCallback, useState } from 'react';
import { CalendarCog, Save, SlidersHorizontal } from 'lucide-react';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { LinkButton } from '../../components/ui/LinkButton.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { SelectField } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { useAuth } from '../auth/authContext.js';
import { fetchAudit } from '../audit/auditApi.js';
import { LATEST, RecordHistory } from '../audit/RecordHistory.jsx';
import { fetchReportingPolicy, saveReportingPolicy } from '../dailyReports/dailyReportsApi.js';

const loadPolicy = (signal) => fetchReportingPolicy(signal);
const loadHistory = (signal) =>
  fetchAudit({ resourceType: 'setting', resourceId: 'reporting_policy', limit: LATEST }, signal);
const YES_NO = [
  { value: 'true', label: 'Yes' },
  { value: 'false', label: 'No' },
];

/** /admin/settings — the daily reporting policy (DAY-001, decision D-46). */
export function SettingsPage() {
  useDocumentTitle('Settings');
  const { hasPermission } = useAuth();
  const { data: policy, error, loading, setData } = useApiData(loadPolicy);
  const [historyVersion, setHistoryVersion] = useState(0);

  return (
    <>
      <PageHeader
        title="Settings"
        description="Company-wide rules for daily updates."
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
        <div className="flex max-w-3xl flex-col gap-4">
          <PolicyForm
            policy={policy}
            canEdit={hasPermission('settings.configure')}
            onSaved={(data) => {
              setData(data);
              setHistoryVersion((v) => v + 1);
            }}
          />
          {hasPermission('audit.view') && (
            <RecordHistory
              key={historyVersion}
              load={loadHistory}
              fullHistoryTo="/admin/audit?resourceType=setting&resourceId=reporting_policy"
            />
          )}
        </div>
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
    }),
    [policy],
  );
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState({});
  const [flash, setFlash] = useState(null);
  const [saving, setSaving] = useState(false);
  const set = (field) => (e) => setValues((prev) => ({ ...prev, [field]: e.target.value }));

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
      <Panel title="Daily reporting policy" icon={SlidersHorizontal}>
        <div className="flex flex-col gap-4">
          {flash && <Alert tone={flash.tone}>{flash.message}</Alert>}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <SelectField
              label="Employees must report by default"
              value={values.defaultRequired}
              onChange={set('defaultRequired')}
              options={YES_NO}
              disabled={!canEdit}
              hint="Each employee can still be set to Required or Exempt."
            />
            <SelectField
              label="Time spent on each entry is required"
              value={values.requireMinutes}
              onChange={set('requireMinutes')}
              options={YES_NO}
              disabled={!canEdit}
            />
            <TextField
              label="Daily deadline (optional)"
              type="time"
              value={values.cutoffTime}
              onChange={set('cutoffTime')}
              error={errors.cutoffTime}
              disabled={!canEdit}
              hint="In the company time zone. Empty = end of the day, and no reminders."
            />
            <TextField
              label="Grace period in minutes"
              type="number"
              inputMode="numeric"
              min={0}
              max={720}
              value={values.graceMinutes}
              onChange={set('graceMinutes')}
              error={errors.graceMinutes}
              disabled={!canEdit}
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
          </div>
          {canEdit && (
            <div>
              <Button type="submit" icon={Save} loading={saving}>
                Save policy
              </Button>
            </div>
          )}
        </div>
      </Panel>
    </form>
  );
}
