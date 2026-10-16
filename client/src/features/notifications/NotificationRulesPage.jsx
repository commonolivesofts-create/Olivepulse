import { useState } from 'react';
import { BellRing, Save } from 'lucide-react';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Checkbox } from '../../components/ui/Checkbox.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { useAuth } from '../auth/authContext.js';
import { fetchAudit } from '../audit/auditApi.js';
import { LATEST, RecordHistory } from '../audit/RecordHistory.jsx';
import { formatMinutes } from '../tasks/taskLabels.js';
import { RULE_TEXT } from './notificationLabels.js';
import { fetchRules, saveRule } from './notificationsApi.js';

const loadRules = (signal) => fetchRules(signal);
const loadHistory = (signal) =>
  fetchAudit({ resourceType: 'setting', resourceId: 'notification_rules', limit: LATEST }, signal);

/** /admin/notifications/rules — which reminders and alerts are on, and their timing (spec 5.2, D-58 … D-63). */
export function NotificationRulesPage() {
  useDocumentTitle('Reminders and alerts');
  const { hasPermission } = useAuth();
  const { data: rules, error, loading, setData } = useApiData(loadRules);
  const [historyVersion, setHistoryVersion] = useState(0);

  const saved = (rule) => {
    setData(rules.map((r) => (r.eventCode === rule.eventCode ? rule : r)));
    setHistoryVersion((v) => v + 1);
  };

  return (
    <>
      <PageHeader
        title="Reminders and alerts"
        description="In-app notifications sent by the background worker. Email follows in a later stage."
      />
      {loading && !rules && <Spinner />}
      {error && <Alert tone="error">{error.message}</Alert>}
      {rules && (
        <div className="flex max-w-3xl flex-col gap-4">
          {rules.map((rule) => (
            <RuleForm key={rule.eventCode} rule={rule} onSaved={saved} />
          ))}
          {hasPermission('audit.view') && (
            <RecordHistory
              key={historyVersion}
              load={loadHistory}
              fullHistoryTo="/admin/audit?resourceType=setting&resourceId=notification_rules"
            />
          )}
        </div>
      )}
    </>
  );
}

function RuleForm({ rule, onSaved }) {
  const text = RULE_TEXT[rule.eventCode];
  const [values, setValues] = useState({
    enabled: rule.enabled,
    leadMinutes: rule.leadMinutes ?? '',
    escalationMinutes: rule.escalationMinutes ?? '',
    notifyManager: rule.notifyManager,
  });
  const [errors, setErrors] = useState({});
  const [flash, setFlash] = useState(null);
  const [saving, setSaving] = useState(false);

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    setErrors({});
    setFlash(null);
    const body = { enabled: values.enabled };
    if (text.lead) body.leadMinutes = Number(values.leadMinutes);
    if (text.escalation) body.escalationMinutes = Number(values.escalationMinutes);
    if (text.manager) body.notifyManager = values.notifyManager;
    try {
      const { data, message } = await saveRule(rule.eventCode, body);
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
      <Panel title={text.title} description={text.who} icon={BellRing}>
        <div className="flex flex-col gap-3">
          {flash && <Alert tone={flash.tone}>{flash.message}</Alert>}
          <p className="text-[13px] text-ink-muted">{text.when}</p>
          <Checkbox
            label="Send this notification"
            checked={values.enabled}
            onChange={(enabled) => setValues((prev) => ({ ...prev, enabled }))}
          />
          {text.lead && (
            <TextField
              label="How long before the due time (minutes)"
              type="number"
              inputMode="numeric"
              min={5}
              value={values.leadMinutes}
              onChange={(e) => setValues((prev) => ({ ...prev, leadMinutes: e.target.value }))}
              error={errors.leadMinutes}
              hint={values.leadMinutes ? `= ${formatMinutes(values.leadMinutes)}` : undefined}
              className="max-w-xs"
            />
          )}
          {text.escalation && (
            <TextField
              label="How long after the deadline (minutes)"
              type="number"
              inputMode="numeric"
              min={5}
              value={values.escalationMinutes}
              onChange={(e) => setValues((prev) => ({ ...prev, escalationMinutes: e.target.value }))}
              error={errors.escalationMinutes}
              hint={values.escalationMinutes ? `= ${formatMinutes(values.escalationMinutes)}` : undefined}
              className="max-w-xs"
            />
          )}
          {text.manager && (
            <Checkbox
              label="Also tell the assignee's manager"
              checked={values.notifyManager}
              onChange={(notifyManager) => setValues((prev) => ({ ...prev, notifyManager }))}
            />
          )}
          <div>
            <Button type="submit" variant="secondary" icon={Save} loading={saving}>
              Save
            </Button>
          </div>
        </div>
      </Panel>
    </form>
  );
}
