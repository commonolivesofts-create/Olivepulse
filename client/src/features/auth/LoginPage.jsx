import { useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router';
import { KeyRound, LogIn } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { TextButton } from '../../components/ui/TextButton.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { PasswordField } from '../../components/ui/PasswordField.jsx';
import { useAuth } from './authContext.js';
import { safeNextPath } from './redirect.js';
import { AuthLayout } from './AuthLayout.jsx';

export function LoginPage() {
  const { status, login, sessionExpired } = useAuth();
  const [searchParams] = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  // Set when the password was right and a code from the authenticator app is needed (5D-1).
  const [challenge, setChallenge] = useState(null);

  if (status === 'authenticated') {
    // No page asked for: the app chooser (Stage 17B), which sends people with one app straight to Home.
    const next = safeNextPath(searchParams.get('next'));
    return <Navigate to={next === '/' ? '/choose-app' : next} replace />;
  }

  if (challenge) {
    return (
      <CodeStep
        challenge={challenge}
        onRestart={(message) => {
          setChallenge(null);
          setFormError(message ?? null);
        }}
      />
    );
  }

  const handleSubmit = async (event) => {
    event.preventDefault();
    setFormError(null);

    const errors = {};
    if (!email.trim()) errors.email = 'Enter your email address.';
    if (!password) errors.password = 'Enter your password.';
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSubmitting(true);
    try {
      const next = await login(email.trim(), password);
      setPassword('');
      if (next?.mfaRequired) {
        setChallenge(next.challenge);
        setSubmitting(false);
      }
      // Otherwise the redirect happens on the next render, once status is "authenticated".
    } catch (error) {
      setPassword('');
      if (error.code === 'VALIDATION_ERROR') setFieldErrors(error.fieldErrors);
      else setFormError(error.message);
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout title="Sign in" description="Use your work email and password.">
      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
        {sessionExpired && !formError && <Alert tone="info">Your session has ended. Please sign in again.</Alert>}
        {formError && <Alert tone="error">{formError}</Alert>}

        <TextField
          label="Email"
          type="email"
          name="email"
          autoComplete="username"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={fieldErrors.email}
          autoFocus
        />
        <PasswordField
          label="Password"
          name="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={fieldErrors.password}
        />
        <Button type="submit" icon={LogIn} loading={submitting} className="w-full">
          Sign in
        </Button>
        <Link to="/forgot-password" className="text-center text-small font-medium text-primary hover:underline">
          Forgot your password?
        </Link>
      </form>
    </AuthLayout>
  );
}

/** Second step: the 6-digit code from the authenticator app, or a recovery code. */
function CodeStep({ challenge, onRestart }) {
  const { verifyMfa } = useAuth();
  const [code, setCode] = useState('');
  const [recovery, setRecovery] = useState(false);
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!code.trim()) {
      setError(recovery ? 'Enter one of your recovery codes.' : 'Enter the 6-digit code.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await verifyMfa(challenge, code.trim());
      // Signed in: the login page redirects on the next render.
    } catch (err) {
      setSubmitting(false);
      setCode('');
      if (err.code === 'MFA_CHALLENGE_EXPIRED') onRestart(err.message);
      else setError(err.fieldErrors?.code ?? err.message);
    }
  };

  return (
    <AuthLayout
      title="Two-step sign-in"
      description={
        recovery
          ? 'Enter one of the recovery codes you saved. Each code works only once.'
          : 'Open your authenticator app and enter the 6-digit code for OlivePulse.'
      }
    >
      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
        <TextField
          key={recovery ? 'recovery' : 'code'}
          label={recovery ? 'Recovery code' : 'Code'}
          name="code"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          error={error}
          autoComplete="one-time-code"
          inputMode={recovery ? 'text' : 'numeric'}
          placeholder={recovery ? 'ABCDE-FGHJK' : '123456'}
          maxLength={recovery ? 20 : 6}
          autoFocus
        />
        <Button type="submit" icon={KeyRound} loading={submitting} className="w-full">
          Continue
        </Button>
        <div className="flex flex-wrap items-center justify-between gap-2 text-small">
          <TextButton
            onClick={() => {
              setRecovery((v) => !v);
              setCode('');
              setError(null);
            }}
          >
            {recovery ? 'Use the code from my app' : 'Use a recovery code instead'}
          </TextButton>
          <TextButton onClick={() => onRestart()}>Start again</TextButton>
        </div>
      </form>
    </AuthLayout>
  );
}
