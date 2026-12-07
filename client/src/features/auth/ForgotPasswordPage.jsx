import { useState } from 'react';
import { Link } from 'react-router';
import { Mail } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { requestPasswordReset } from './authApi.js';
import { AuthLayout } from './AuthLayout.jsx';

/** Asks for a reset link. Always shows the same confirmation, whether or not the email has an account (AC-13). */
export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState(null);
  const [sentMessage, setSentMessage] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!email.trim()) {
      setError('Enter your email address.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const { message } = await requestPasswordReset(email.trim());
      setSentMessage(message);
    } catch (err) {
      setError(err.fieldErrors?.email ?? err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout title="Reset your password" description="We will email you a link to choose a new password.">
      {sentMessage ? (
        <>
          <Alert tone="success">{sentMessage}</Alert>
          <BackToSignIn />
        </>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
          <TextField
            label="Email"
            type="email"
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={error ?? undefined}
            autoFocus
          />
          <Button type="submit" icon={Mail} loading={submitting} className="w-full">
            Send reset link
          </Button>
          <BackToSignIn />
        </form>
      )}
    </AuthLayout>
  );
}

function BackToSignIn() {
  return (
    <Link to="/login" className="mt-1 block text-center text-small font-medium text-primary hover:underline">
      Back to sign in
    </Link>
  );
}
