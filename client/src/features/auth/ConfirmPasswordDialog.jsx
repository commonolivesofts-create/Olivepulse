import { useState } from 'react';
import { ShieldCheck } from '../../components/ui/symbols.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { PasswordField } from '../../components/ui/PasswordField.jsx';
import { confirmPassword } from './reauthStore.js';

/** Asks for the current password before a sensitive change; valid for 15 minutes (decision D-15). */
export function ConfirmPasswordDialog({ onConfirmed, onCancel }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [checking, setChecking] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    if (!password) {
      setError('Enter your password.');
      return;
    }
    setChecking(true);
    setError(null);
    try {
      onConfirmed(await confirmPassword(password));
    } catch (err) {
      setError(err.fieldErrors?.password ?? err.message);
      setPassword('');
      setChecking(false);
    }
  };

  return (
    <Dialog
      open
      onClose={onCancel}
      title="Confirm your password"
      description="This change needs your password (roles, permissions, email server). You won't be asked again for 15 minutes."
      footer={
        <>
          <Button variant="secondary" onClick={onCancel} disabled={checking}>
            Cancel
          </Button>
          <Button type="submit" form="confirm-password-form" icon={ShieldCheck} loading={checking}>
            Confirm
          </Button>
        </>
      }
    >
      <form id="confirm-password-form" onSubmit={submit} noValidate>
        <PasswordField
          label="Your password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={error ?? undefined}
          autoFocus
        />
      </form>
    </Dialog>
  );
}
