import { useCallback, useState } from 'react';
import { ConfirmPasswordDialog } from './ConfirmPasswordDialog.jsx';
import { ReauthCancelled, clearReauthToken, getValidReauthToken } from './reauthStore.js';

/**
 * Runs a sensitive action with a recent password confirmation (D-15).
 * `run(token => apiCall(token))` asks for the password only when no valid confirmation exists,
 * and asks again if the server says it has expired. Render `dialog` somewhere in the page.
 * Rejects with ReauthCancelled when the person closes the dialog.
 */
export function useReauth() {
  const [pending, setPending] = useState(null);

  const requestToken = useCallback(() => {
    const token = getValidReauthToken();
    if (token) return Promise.resolve(token);
    return new Promise((resolve, reject) => setPending({ resolve, reject }));
  }, []);

  const run = useCallback(
    async (action) => {
      const token = await requestToken();
      try {
        return await action(token);
      } catch (error) {
        if (error.code !== 'REAUTH_REQUIRED') throw error;
        clearReauthToken();
        return action(await requestToken());
      }
    },
    [requestToken],
  );

  const dialog = pending ? (
    <ConfirmPasswordDialog
      onConfirmed={(token) => {
        pending.resolve(token);
        setPending(null);
      }}
      onCancel={() => {
        pending.reject(new ReauthCancelled());
        setPending(null);
      }}
    />
  ) : null;

  return { run, dialog };
}
