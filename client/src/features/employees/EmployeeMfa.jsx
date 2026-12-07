import { useCallback, useState } from 'react';
import { ShieldOff } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { TextAreaField } from '../../components/ui/TextAreaField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { apiRequest } from '../../services/apiClient.js';
import { formatDateTime } from '../../utils/format.js';
import { ReauthCancelled, reauthHeader } from '../auth/reauthStore.js';
import { useReauth } from '../auth/useReauth.jsx';

const fetchEmployeeMfa = (id, signal) => apiRequest(`/employees/${id}/mfa`, { signal });
const removeEmployeeMfa = (id, reason, reauthToken) =>
  apiRequest(`/employees/${id}/mfa`, { method: 'DELETE', body: { reason }, headers: reauthHeader(reauthToken) });

/**
 * Someone else's two-step sign-in on their employee page (5D-1, users.reset_mfa): whether it is on, and —
 * when they lost their phone and their recovery codes — removing it, with a reason and your password.
 */
export function EmployeeMfa({ employee, isSelf, onMessage }) {
  const load = useCallback((signal) => fetchEmployeeMfa(employee.id, signal), [employee.id]);
  const { data, reload } = useApiData(load);
  const [open, setOpen] = useState(false);
  if (!data) return null;

  return (
    <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-line pt-4">
      <span className="text-ink-muted">Two-step sign-in</span>
      {data.enabled ? <Badge tone="success">On since {formatDateTime(data.enabledAt)}</Badge> : <Badge>Off</Badge>}
      {data.enabled && !isSelf && (
        <Button variant="secondary" icon={ShieldOff} onClick={() => setOpen(true)}>
          Remove two-step sign-in
        </Button>
      )}
      {open && (
        <RemoveDialog
          employee={employee}
          onClose={() => setOpen(false)}
          onRemoved={(message) => {
            setOpen(false);
            reload();
            onMessage(message);
          }}
        />
      )}
    </div>
  );
}

function RemoveDialog({ employee, onClose, onRemoved }) {
  const { run, dialog } = useReauth();
  const [reason, setReason] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const remove = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { message } = await run((token) => removeEmployeeMfa(employee.id, reason.trim() || undefined, token));
      onRemoved(message);
    } catch (err) {
      if (!(err instanceof ReauthCancelled)) setError(err.message);
      setBusy(false);
    }
  };

  return (
    <>
      <Dialog
        open
        onClose={onClose}
        title="Remove two-step sign-in?"
        description={`${employee.displayName} will sign in with their password only until they turn it on again.`}
      >
        <form onSubmit={remove} noValidate className="flex flex-col gap-4">
          {error && <Alert tone="error">{error}</Alert>}
          <p className="text-ink">
            Do this only when they lost their phone and their recovery codes. They will get an email, and it is recorded
            in the audit log.
          </p>
          <TextAreaField
            label="Reason (optional)"
            rows={2}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Lost phone"
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="danger" icon={ShieldOff} loading={busy}>
              Remove
            </Button>
          </div>
        </form>
      </Dialog>
      {/* Outside the form: the password dialog has a form of its own. */}
      {dialog}
    </>
  );
}
