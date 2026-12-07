import { useState } from 'react';
import { ScrollText, Save, Send, Server } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Checkbox } from '../../components/ui/Checkbox.jsx';
import { LinkButton } from '../../components/ui/LinkButton.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { PasswordField } from '../../components/ui/PasswordField.jsx';
import { SelectField } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { useAuth } from '../auth/authContext.js';
import { ReauthCancelled } from '../auth/reauthStore.js';
import { useReauth } from '../auth/useReauth.jsx';
import { fetchAudit } from '../audit/auditApi.js';
import { LATEST, RecordHistory } from '../audit/RecordHistory.jsx';
import { fetchEmailSettings, saveEmailSettings, sendTestEmail } from './notificationsApi.js';

const loadSettings = (signal) => fetchEmailSettings(signal);
const loadHistory = (signal) =>
  fetchAudit({ resourceType: 'setting', resourceId: 'email_settings', limit: LATEST }, signal);
const TLS_OPTIONS = [
  { value: 'STARTTLS', label: 'STARTTLS (usually port 587) — recommended' },
  { value: 'TLS', label: 'TLS from the start (usually port 465)' },
  { value: 'NONE', label: 'None — only for a local test mail server' },
];

/** /admin/email — the company SMTP server (D-6, AUTH-004), test email and links to the delivery log. */
export function EmailSettingsPage() {
  useDocumentTitle('Email');
  const { me, hasPermission } = useAuth();
  const { data, error, loading, setData } = useApiData(loadSettings);
  const [historyVersion, setHistoryVersion] = useState(0);
  const [test, setTest] = useState(null);
  const [testing, setTesting] = useState(false);

  const runTest = async () => {
    setTesting(true);
    setTest(null);
    try {
      const { message } = await sendTestEmail();
      setTest({ tone: 'success', message });
    } catch (err) {
      setTest({ tone: 'error', message: err.message });
    }
    setTesting(false);
    setHistoryVersion((v) => v + 1);
  };

  return (
    <>
      <PageHeader
        title="Email"
        description="The mail server OlivePulse uses for invitations, password resets and notification emails."
        actions={
          hasPermission('notifications.view_deliveries') && (
            <LinkButton to="/admin/notifications/deliveries" icon={ScrollText}>
              Email log
            </LinkButton>
          )
        }
      />
      {loading && !data && <Spinner />}
      {error && <Alert tone="error">{error.message}</Alert>}
      {data && (
        <div className="op-form">
          <Alert tone={data.transport.kind === 'smtp-admin' ? 'success' : 'info'} title="Emails are going to">
            {data.transport.label}
          </Alert>

          <Panel title="Test email" icon={Send}>
            <div className="flex flex-col gap-3">
              <p className="text-ink-muted">Sends a short test email to your own address ({me.user.email}).</p>
              {test && <Alert tone={test.tone}>{test.message}</Alert>}
              <div>
                <Button variant="secondary" icon={Send} loading={testing} onClick={runTest}>
                  Send test email
                </Button>
              </div>
            </div>
          </Panel>

          <SettingsForm
            data={data}
            onSaved={(saved) => {
              setData(saved);
              setHistoryVersion((v) => v + 1);
            }}
          />

          {hasPermission('audit.view') && (
            <RecordHistory
              key={historyVersion}
              load={loadHistory}
              fullHistoryTo="/admin/audit?resourceType=setting&resourceId=email_settings"
            />
          )}
        </div>
      )}
    </>
  );
}

function SettingsForm({ data, onSaved }) {
  const current = data.settings;
  const { run, dialog } = useReauth();
  const [values, setValues] = useState({
    host: current?.host ?? '',
    port: String(current?.port ?? 587),
    tlsMode: current?.tlsMode ?? 'STARTTLS',
    username: current?.username ?? '',
    password: '',
    fromName: current?.fromName ?? 'OlivePulse',
    fromAddress: current?.fromAddress ?? '',
    active: current?.active ?? false,
  });
  const [errors, setErrors] = useState({});
  const [flash, setFlash] = useState(null);
  const [saving, setSaving] = useState(false);
  const set = (field) => (e) => setValues((prev) => ({ ...prev, [field]: e.target.value }));

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    setErrors({});
    setFlash(null);
    const body = {
      host: values.host,
      port: Number(values.port),
      tlsMode: values.tlsMode,
      username: values.username,
      fromName: values.fromName,
      fromAddress: values.fromAddress,
      active: values.active,
      // Empty = keep the stored password; it is never sent back to the browser.
      ...(values.password ? { password: values.password } : {}),
    };
    try {
      const { data: saved, message } = await run((token) => saveEmailSettings(body, token));
      setValues((prev) => ({ ...prev, password: '' }));
      onSaved(saved);
      setFlash({ tone: 'success', message });
    } catch (err) {
      if (!(err instanceof ReauthCancelled)) {
        setErrors(err.fieldErrors ?? {});
        setFlash({ tone: 'error', message: err.message });
      }
    }
    setSaving(false);
  };

  return (
    <>
      <form onSubmit={save} noValidate>
        <Panel title="Mail server (SMTP)" icon={Server}>
          <div className="flex flex-col gap-4">
            {flash && <Alert tone={flash.tone}>{flash.message}</Alert>}
            {!data.canStorePassword && (
              <Alert tone="warning" title="A password cannot be saved yet">
                EMAIL_SECRET_KEY is missing in server/.env. Servers without a user name still work.
              </Alert>
            )}
            {current?.hasPassword && !current.passwordReadable && (
              <Alert tone="warning">
                The saved password was encrypted with a different EMAIL_SECRET_KEY and can no longer be used. Type it
                again.
              </Alert>
            )}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_8rem]">
              <TextField
                label="Server"
                value={values.host}
                onChange={set('host')}
                error={errors.host}
                placeholder="smtp.office365.com"
              />
              <TextField
                label="Port"
                type="number"
                inputMode="numeric"
                value={values.port}
                onChange={set('port')}
                error={errors.port}
              />
            </div>
            <SelectField
              label="Connection security"
              value={values.tlsMode}
              onChange={set('tlsMode')}
              options={TLS_OPTIONS}
            />
            <div className="op-fields grid grid-cols-1 gap-x-4 gap-y-3 @lg:grid-cols-2 @3xl:grid-cols-3 @5xl:grid-cols-4">
              <TextField
                label="User name (optional)"
                value={values.username}
                onChange={set('username')}
                error={errors.username}
                autoComplete="off"
              />
              <PasswordField
                label="Password"
                value={values.password}
                onChange={set('password')}
                error={errors.password}
                autoComplete="new-password"
                placeholder={current?.hasPassword ? 'Saved — leave empty to keep it' : ''}
                hint="Stored encrypted and never shown again."
              />
            </div>
            <div className="op-fields grid grid-cols-1 gap-x-4 gap-y-3 @lg:grid-cols-2 @3xl:grid-cols-3 @5xl:grid-cols-4">
              <TextField
                label="Sender name"
                value={values.fromName}
                onChange={set('fromName')}
                error={errors.fromName}
              />
              <TextField
                label="Sender address"
                type="email"
                value={values.fromAddress}
                onChange={set('fromAddress')}
                error={errors.fromAddress}
                placeholder="no-reply@yourcompany.com"
              />
            </div>
            <Checkbox
              label="Send real emails with this server"
              checked={values.active}
              onChange={(active) => setValues((prev) => ({ ...prev, active }))}
            />
            <p className="text-small text-ink-muted">
              While this is off, emails follow MAIL_TRANSPORT in server/.env — in development they are saved in
              server/.mail and nothing is sent. Saving asks for your password.
            </p>
            <div>
              <Button type="submit" icon={Save} loading={saving}>
                Save email settings
              </Button>
            </div>
          </div>
        </Panel>
      </form>
      {/* Outside the form: the password dialog has a form of its own. */}
      {dialog}
    </>
  );
}
