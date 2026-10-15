import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { PasswordField } from '../../components/ui/PasswordField.jsx';
import { activateAccount } from './authApi.js';
import { AuthLayout } from './AuthLayout.jsx';

const MIN_LENGTH = 12;

/** New users open the link from their invitation (or from admin:create) and choose a password. */
export function ActivatePage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [linkError, setLinkError] = useState(token ? null : 'This activation link is not complete.');
  const [formError, setFormError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  if (done) {
    return (
      <AuthLayout title="Account activated">
        <Alert tone="success">Your password is set. You can now sign in.</Alert>
        <Link
          to="/login"
          className="mt-4 inline-flex h-control w-full items-center justify-center rounded-md bg-primary font-medium text-white hover:bg-primary-hover"
        >
          Go to sign in
        </Link>
      </AuthLayout>
    );
  }

  if (linkError) {
    return (
      <AuthLayout title="Activation link problem">
        <Alert tone="error">{linkError}</Alert>
        <p className="mt-4 text-ink-muted">Ask your administrator to send you a new activation link.</p>
      </AuthLayout>
    );
  }

  const handleSubmit = async (event) => {
    event.preventDefault();
    setFormError(null);

    const errors = {};
    if (password.length < MIN_LENGTH) errors.password = `Use at least ${MIN_LENGTH} characters.`;
    if (confirm !== password) errors.confirm = 'The two passwords do not match.';
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSubmitting(true);
    try {
      await activateAccount(token, password);
      setDone(true);
    } catch (error) {
      if (error.code === 'INVALID_TOKEN') setLinkError(error.message);
      else if (error.code === 'VALIDATION_ERROR') setFieldErrors(error.fieldErrors);
      else setFormError(error.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout title="Activate your account" description="Choose a password to finish setting up your account.">
      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
        {formError && <Alert tone="error">{formError}</Alert>}
        <PasswordField
          label="New password"
          name="new-password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={fieldErrors.password}
          hint={`At least ${MIN_LENGTH} characters. A short sentence is easy to remember and hard to guess.`}
          autoFocus
        />
        <PasswordField
          label="Confirm password"
          name="confirm-password"
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          error={fieldErrors.confirm}
        />
        <Button type="submit" loading={submitting} className="w-full">
          Activate account
        </Button>
      </form>
    </AuthLayout>
  );
}
