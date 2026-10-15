import { useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router';
import { LogIn } from 'lucide-react';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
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

  if (status === 'authenticated') return <Navigate to={safeNextPath(searchParams.get('next'))} replace />;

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
      await login(email.trim(), password);
      // The redirect happens on the next render, once status is "authenticated".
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
        <Link to="/forgot-password" className="text-center text-[13px] font-medium text-primary hover:underline">
          Forgot your password?
        </Link>
      </form>
    </AuthLayout>
  );
}
