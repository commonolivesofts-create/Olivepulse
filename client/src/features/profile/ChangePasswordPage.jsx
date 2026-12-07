import { useState } from 'react';
import { KeyRound } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { PasswordField } from '../../components/ui/PasswordField.jsx';
import { changePassword } from './profileApi.js';

const MIN_LENGTH = 12;
const EMPTY = { currentPassword: '', newPassword: '', confirm: '' };

export function ChangePasswordPage() {
  const [values, setValues] = useState(EMPTY);
  const [fieldErrors, setFieldErrors] = useState({});
  const [result, setResult] = useState(null);
  const [saving, setSaving] = useState(false);

  const set = (field) => (event) => setValues((prev) => ({ ...prev, [field]: event.target.value }));

  const handleSubmit = async (event) => {
    event.preventDefault();
    setResult(null);

    const errors = {};
    if (!values.currentPassword) errors.currentPassword = 'Enter your current password.';
    if (values.newPassword.length < MIN_LENGTH) errors.newPassword = `Use at least ${MIN_LENGTH} characters.`;
    if (values.confirm !== values.newPassword) errors.confirm = 'The two passwords do not match.';
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSaving(true);
    try {
      const { data } = await changePassword(values.currentPassword, values.newPassword);
      setValues(EMPTY);
      const others = data.otherSessionsRevoked;
      setResult({
        tone: 'success',
        message:
          others > 0
            ? `Password changed. ${others} other device${others === 1 ? ' was' : 's were'} signed out.`
            : 'Password changed.',
      });
    } catch (error) {
      if (error.code === 'VALIDATION_ERROR') setFieldErrors(error.fieldErrors);
      else setResult({ tone: 'error', message: error.message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader title="Change password" description="Other devices are signed out when you change it." />
      <Panel className="max-w-lg">
        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
          {result && <Alert tone={result.tone}>{result.message}</Alert>}
          <PasswordField
            label="Current password"
            autoComplete="current-password"
            value={values.currentPassword}
            onChange={set('currentPassword')}
            error={fieldErrors.currentPassword}
          />
          <PasswordField
            label="New password"
            autoComplete="new-password"
            value={values.newPassword}
            onChange={set('newPassword')}
            error={fieldErrors.newPassword}
            hint={`At least ${MIN_LENGTH} characters. Common passwords are not accepted.`}
          />
          <PasswordField
            label="Confirm new password"
            autoComplete="new-password"
            value={values.confirm}
            onChange={set('confirm')}
            error={fieldErrors.confirm}
          />
          <div>
            <Button type="submit" icon={KeyRound} loading={saving}>
              Change password
            </Button>
          </div>
        </form>
      </Panel>
    </>
  );
}
