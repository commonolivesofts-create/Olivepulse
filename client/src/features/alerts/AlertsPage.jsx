import { useCallback, useState } from 'react';
import { Hand, RefreshCw, Save, ShieldCheck } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { FilterBar } from '../../components/ui/FilterBar.jsx';
import { FormGrid } from '../../components/ui/FormGrid.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { FilterSelect } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { CodeChip, Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { TextButton } from '../../components/ui/TextButton.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { apiRequest } from '../../services/apiClient.js';
import { formatDateTime } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';

const TYPE_LABELS = {
  COLLECTOR_OFFLINE: 'Collector offline',
  UPLOAD_FAILED: 'Uploads failing',
  RECOVERY_FAILED: 'Recovery failed',
  APPROVAL_BACKLOG: 'Approval backlog',
  ATTENDANCE_NOT_LOCKED: 'Attendance not locked',
  PAYROLL_NOT_LOCKED: 'Payroll not locked',
};
const SEVERITY = {
  CRITICAL: { label: 'Critical', tone: 'danger' },
  WARNING: { label: 'Warning', tone: 'warning' },
  INFO: { label: 'Info', tone: 'info' },
};
const THRESHOLDS = [
  { name: 'collectorOfflineMinutes', label: 'Collector offline after (minutes)', min: 5, max: 1440 },
  { name: 'recoveryLookbackDays', label: 'Look at recoveries of the last (days)', min: 1, max: 60 },
  { name: 'backlogDays', label: 'A request is late after (days)', min: 1, max: 60 },
  { name: 'backlogCount', label: 'Backlog from this many late requests', min: 1, max: 1000 },
];

/** /hrms/alerts — operational alerts (Stage 13B, row 191). */
export function AlertsPage() {
  useDocumentTitle('Alerts');
  const { hasPermission } = useAuth();
  const canConfigure = hasPermission('alerts.configure');
  const [status, setStatus] = useState('OPEN');
  const load = useCallback((signal) => apiRequest(`/alerts?status=${status}`, { signal }), [status]);
  const { data, error, loading, reload } = useApiData(load);
  const [flash, setFlash] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [busy, setBusy] = useState(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const act = async (key, fn) => {
    setBusy(key);
    setActionError(null);
    try {
      setFlash((await fn()).message);
      reload();
    } catch (err) {
      setActionError(err.message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="HRMS · Alerts"
        title="Alerts"
        description="Problems that need attention: collectors, uploads, recovery, waiting requests and payroll locks. An alert closes by itself when the problem is gone."
        actions={
          canConfigure && (
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" icon={Save} onClick={() => setSettingsOpen(true)}>
                Thresholds
              </Button>
              <Button
                icon={RefreshCw}
                loading={busy === 'check'}
                onClick={() => act('check', () => apiRequest('/alerts/check', { method: 'POST' }))}
              >
                Check now
              </Button>
            </div>
          )
        }
      />
      <FilterBar>
        <FilterSelect
          label="Show"
          value={status}
          onChange={setStatus}
          options={[
            { value: 'OPEN', label: 'Open' },
            { value: 'RESOLVED', label: 'Resolved' },
            { value: 'ALL', label: 'All' },
          ]}
        />
      </FilterBar>
      {flash && (
        <Alert tone="success" className="mb-4">
          {flash}
        </Alert>
      )}
      {(error || actionError) && <Alert tone="error">{error?.message ?? actionError}</Alert>}
      {loading && !data && <Spinner />}
      {data && data.length === 0 && (
        <EmptyState icon={ShieldCheck} title={status === 'OPEN' ? 'All clear' : 'No alerts'}>
          {status === 'OPEN' ? 'Nothing needs attention right now.' : 'No alerts match this filter.'}
        </EmptyState>
      )}
      {data && data.length > 0 && (
        <Table>
          <TableHead>
            <Th>Alert</Th>
            <Th>Type</Th>
            <Th>Since</Th>
            <Th>Status</Th>
            <Th>
              <span className="sr-only">Actions</span>
            </Th>
          </TableHead>
          <TableBody>
            {data.map((a) => (
              <Tr key={a.id}>
                <Td>
                  <div className="flex items-start gap-2">
                    <Badge tone={SEVERITY[a.severity].tone}>{SEVERITY[a.severity].label}</Badge>
                    <span className="text-ink">{a.title}</span>
                  </div>
                  {a.entity && (
                    <span className="mt-1 block">
                      <CodeChip>{a.entity.code}</CodeChip>
                    </span>
                  )}
                </Td>
                <Td className="text-ink-muted">{TYPE_LABELS[a.type] ?? a.type}</Td>
                <Td className="whitespace-nowrap text-ink-muted">
                  {formatDateTime(a.firstSeenAt)}
                  <span className="block text-caption">last seen {formatDateTime(a.lastSeenAt)}</span>
                </Td>
                <Td>
                  {a.status === 'OPEN' ? <Badge tone="warning">Open</Badge> : <Badge tone="success">Resolved</Badge>}
                  {a.acknowledgedBy && (
                    <span className="block text-caption text-ink-muted">Handled by {a.acknowledgedBy}</span>
                  )}
                  {a.resolvedAt && (
                    <span className="block text-caption text-ink-muted">{formatDateTime(a.resolvedAt)}</span>
                  )}
                </Td>
                <Td>
                  {a.status === 'OPEN' && !a.acknowledgedAt && (
                    <TextButton
                      icon={Hand}
                      onClick={() =>
                        act(`ack-${a.id}`, () => apiRequest(`/alerts/${a.id}/acknowledge`, { method: 'POST' }))
                      }
                      label={`I am handling: ${a.title}`}
                    >
                      I’m on it
                    </TextButton>
                  )}
                </Td>
              </Tr>
            ))}
          </TableBody>
        </Table>
      )}
      {settingsOpen && (
        <ThresholdsDialog
          onClose={() => setSettingsOpen(false)}
          onDone={(message) => {
            setSettingsOpen(false);
            setFlash(message);
          }}
        />
      )}
    </>
  );
}

function ThresholdsDialog({ onClose, onDone }) {
  const load = useCallback((signal) => apiRequest('/alerts/settings', { signal }), []);
  const { data } = useApiData(load);
  const [v, setV] = useState(null);
  const values = v ?? (data ? Object.fromEntries(THRESHOLDS.map((t) => [t.name, String(data[t.name])])) : null);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    setErrors({});
    setFormError(null);
    try {
      const body = Object.fromEntries(THRESHOLDS.map((t) => [t.name, Number(values[t.name])]));
      onDone((await apiRequest('/alerts/settings', { method: 'PUT', body })).message);
    } catch (err) {
      setErrors(err.fieldErrors ?? {});
      setFormError(err.message);
      setSaving(false);
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title="Alert thresholds"
      description="When a problem becomes an alert. Payroll alerts use the cut-off and payment days of Payroll setup."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button icon={Save} onClick={save} loading={saving} disabled={!values}>
            Save
          </Button>
        </>
      }
    >
      {!values ? (
        <Spinner />
      ) : (
        <div className="flex flex-col gap-3">
          {formError && <Alert tone="error">{formError}</Alert>}
          <FormGrid>
            {THRESHOLDS.map((t) => (
              <TextField
                key={t.name}
                label={t.label}
                type="number"
                min={t.min}
                max={t.max}
                value={values[t.name]}
                onChange={(e) => setV({ ...values, [t.name]: e.target.value })}
                error={errors[t.name]}
              />
            ))}
          </FormGrid>
        </div>
      )}
    </Dialog>
  );
}
