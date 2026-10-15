import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { PasswordField } from '../../components/ui/PasswordField.jsx';
import { resetPassword } from './authApi.js';
import { AuthLayout } from './AuthLayout.jsx';

const MIN_LENGTH = 12;

/** Opened from the reset email: choose a new password. Signs the user out on every device. */
export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [linkError, setLinkError] = useState(token ? null : 'This reset link is not complete.');
  const [formError, setFormError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  if (done) {
    return (
      <AuthLayout title="Password changed">
        <Alert tone="success">Your password has been reset. You were signed out on all devices.</Alert>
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
      <AuthLayout title="Reset link problem">
        <Alert tone="error">{linkError}</Alert>
        <Link
          to="/forgot-password"
          className="mt-4 block text-center text-[13px] font-medium text-primary hover:underline"
        >
          Request a new link
        </Link>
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
      await resetPassword(token, password);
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
    <AuthLayout title="Choose a new password">
      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
        {formError && <Alert tone="error">{formError}</Alert>}
        <PasswordField
          label="New password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={fieldErrors.password}
          hint={`At least ${MIN_LENGTH} characters. Common passwords are not accepted.`}
          autoFocus
        />
        <PasswordField
          label="Confirm new password"
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          error={fieldErrors.confirm}
        />
        <Button type="submit" loading={submitting} className="w-full">
          Set new password
        </Button>
      </form>
    </AuthLayout>
  );
}
