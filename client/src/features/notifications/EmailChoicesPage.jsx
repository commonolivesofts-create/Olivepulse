import { useState } from 'react';
import { MailCheck, Save } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Checkbox } from '../../components/ui/Checkbox.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { RULE_TEXT } from './notificationLabels.js';
import { fetchPreferences, savePreferences } from './notificationsApi.js';

const loadPreferences = (signal) => fetchPreferences(signal);

/**
 * /me/notifications — which notifications also come by email (NOT-002, decision D-67). In-app notifications
 * always stay on; emails the company has switched off cannot be switched on here.
 */
export function EmailChoicesPage() {
  useDocumentTitle('Email choices');
  const { data, error, loading } = useApiData(loadPreferences);

  return (
    <>
      <PageHeader
        title="Email choices"
        description="Everything always appears under Notifications in the app. Choose what also comes by email."
      />
      {loading && !data && <Spinner />}
      {error && <Alert tone="error">{error.message}</Alert>}
      {data && <ChoicesForm preferences={data} />}
    </>
  );
}

function ChoicesForm({ preferences }) {
  const [values, setValues] = useState(() => Object.fromEntries(preferences.map((p) => [p.eventCode, p.emailEnabled])));
  const [flash, setFlash] = useState(null);
  const [saving, setSaving] = useState(false);

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    setFlash(null);
    try {
      const { message } = await savePreferences(
        preferences
          .filter((p) => p.emailAvailable)
          .map((p) => ({ eventCode: p.eventCode, emailEnabled: values[p.eventCode] })),
      );
      setFlash({ tone: 'success', message });
    } catch (err) {
      setFlash({ tone: 'error', message: err.message });
    }
    setSaving(false);
  };

  return (
    <form onSubmit={save} noValidate className="max-w-2xl">
      <Panel title="Email me about" icon={MailCheck}>
        <div className="flex flex-col gap-4">
          {flash && <Alert tone={flash.tone}>{flash.message}</Alert>}
          <ul className="divide-y divide-line">
            {preferences.map((p) => (
              <li key={p.eventCode} className="flex items-start gap-3 py-3 first:pt-0">
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-ink">{RULE_TEXT[p.eventCode]?.title ?? p.eventCode}</p>
                  <p className="text-small text-ink-muted">{RULE_TEXT[p.eventCode]?.when}</p>
                </div>
                <Checkbox
                  label={`Email me: ${RULE_TEXT[p.eventCode]?.title ?? p.eventCode}`}
                  hideLabel
                  checked={p.emailAvailable && values[p.eventCode]}
                  locked={!p.emailAvailable}
                  lockedReason="Email is switched off for everyone by an Admin."
                  onChange={(on) => setValues((prev) => ({ ...prev, [p.eventCode]: on }))}
                />
              </li>
            ))}
          </ul>
          <div>
            <Button type="submit" icon={Save} loading={saving}>
              Save my choices
            </Button>
          </div>
        </div>
      </Panel>
    </form>
  );
}
