import { useCallback, useState } from 'react';
import { Activity, Download, History, RefreshCw, RotateCcw, Save, Settings2 } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { FormGrid } from '../../components/ui/FormGrid.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { SelectField } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { CodeChip, Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDateTime } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import { EntitySwitcher } from '../hrms/EntitySwitcher.jsx';
import { localToday } from '../hrms/hrmsLabels.js';
import { useActiveEntity } from '../hrms/useActiveEntity.js';
import {
  downloadSyncReport,
  fetchBiometricHealth,
  fetchBiometricSettings,
  listBatches,
  listRecovery,
  requestRecovery,
  saveBiometricSettings,
} from './biometricApi.js';

const STATE = {
  ONLINE: { label: 'Online', tone: 'success' },
  OFFLINE: { label: 'Offline', tone: 'danger' },
  NEVER: { label: 'Never connected', tone: 'warning' },
  REVOKED: { label: 'Revoked', tone: 'neutral' },
  CONNECTED: { label: 'Connected', tone: 'success' },
  DISCONNECTED: { label: 'Not reachable', tone: 'danger' },
  UNKNOWN: { label: 'Unknown (collector offline)', tone: 'neutral' },
};
const RECOVERY = {
  QUEUED: { label: 'Waiting for the collector', tone: 'warning' },
  IN_PROGRESS: { label: 'Reading', tone: 'info' },
  DONE: { label: 'Done', tone: 'success' },
  FAILED: { label: 'Failed', tone: 'danger' },
};
const loadSettings = (signal) => fetchBiometricSettings(signal);
const toIso = (local) => (local ? `${local}:00+05:30` : null);
const monthStart = () => `${localToday().slice(0, 7)}-01`;

/** /hrms/biometric/health — collector and device health, re-reads, sync history, settings, report (rows 65–83, 180, 189). */
export function BiometricHealthPage() {
  useDocumentTitle('Biometric health');
  const { hasPermission } = useAuth();
  const canManage = hasPermission('biometric.manage');
  const { context, entityId, setEntityId, error } = useActiveEntity();
  const [version, setVersion] = useState(0);
  return (
    <>
      <PageHeader
        eyebrow="HRMS · Attendance"
        title="Biometric health"
        description="Is every collector PC sending, and can it reach its devices? Collectors call in every minute."
        actions={
          <>
            <EntitySwitcher context={context} entityId={entityId} onChange={setEntityId} />
            <Button variant="secondary" icon={RefreshCw} onClick={() => setVersion((v) => v + 1)}>
              Refresh
            </Button>
          </>
        }
      />
      {error && <Alert tone="error">{error.message}</Alert>}
      {entityId && (
        <div className="op-page" key={`${entityId}-${version}`}>
          <Health entityId={entityId} canManage={canManage} />
          <Recovery entityId={entityId} canManage={canManage} />
          <Batches entityId={entityId} />
          <SettingsAndReport entityId={entityId} canManage={canManage} />
        </div>
      )}
    </>
  );
}

function Health({ entityId }) {
  const load = useCallback((signal) => fetchBiometricHealth(entityId, signal), [entityId]);
  const { data, error, loading } = useApiData(load);
  if (loading && !data) return <Spinner />;
  if (error) return <Alert tone="error">{error.message}</Alert>;
  if (!data) return null;
  if (data.devices.length === 0) {
    return (
      <Panel>
        <EmptyState icon={Activity} title="No devices in this entity yet">
          Add collectors and devices on the Biometric devices page.
        </EmptyState>
      </Panel>
    );
  }
  return (
    <>
      <Panel title="Collectors" icon={Activity} bodyClassName="">
        <Table stack>
          <TableHead>
            <Th>Collector</Th>
            <Th>State</Th>
            <Th>Last heard from</Th>
            <Th>Waiting to send</Th>
            <Th>Version</Th>
            <Th>Warnings</Th>
          </TableHead>
          <TableBody>
            {data.collectors.map((c) => (
              <Tr key={c.id}>
                <Td>
                  <span className="font-medium text-ink">{c.machineLabel}</span> <CodeChip>{c.code}</CodeChip>
                </Td>
                <Td>
                  <Badge tone={STATE[c.state].tone}>{STATE[c.state].label}</Badge>
                  {c.recovering && <Badge tone="info">Re-reading</Badge>}
                </Td>
                <Td className="text-ink-muted">{c.lastHeartbeatAt ? formatDateTime(c.lastHeartbeatAt) : '—'}</Td>
                <Td className="font-mono text-ink tabular-nums">
                  {c.queue ? `${c.queue.pending}${c.queue.failed ? ` (${c.queue.failed} failed)` : ''}` : '—'}
                </Td>
                <Td className="font-mono text-ink-muted">{c.version ?? '—'}</Td>
                <Td className="text-small text-warning-text">{c.warnings.join(' ') || '—'}</Td>
              </Tr>
            ))}
          </TableBody>
        </Table>
      </Panel>
      <Panel title="Devices" description="Counts are for the last 7 days." icon={Activity} bodyClassName="">
        <Table stack>
          <TableHead>
            <Th>Device</Th>
            <Th>State</Th>
            <Th>Last scan</Th>
            <Th>Used / not mapped / repeats</Th>
            <Th>Logs on device</Th>
            <Th>Warnings</Th>
          </TableHead>
          <TableBody>
            {data.devices.map((d) => (
              <Tr key={d.id}>
                <Td>
                  <span className="font-medium text-ink">{d.name}</span> <CodeChip>{d.code}</CodeChip>
                </Td>
                <Td>
                  <Badge tone={STATE[d.state].tone}>{STATE[d.state].label}</Badge>
                </Td>
                <Td className="text-ink-muted">{d.lastEventAt ? formatDateTime(d.lastEventAt) : '—'}</Td>
                <Td className="font-mono text-ink tabular-nums">
                  {d.lastSevenDays.used} / {d.lastSevenDays.unmapped} / {d.lastSevenDays.repeats}
                </Td>
                <Td className="font-mono text-ink-muted tabular-nums">{d.retainedCount ?? '—'}</Td>
                <Td className="text-small text-warning-text">{d.warnings.join(' ') || '—'}</Td>
              </Tr>
            ))}
          </TableBody>
        </Table>
      </Panel>
    </>
  );
}

function Recovery({ entityId, canManage }) {
  const loadList = useCallback((signal) => listRecovery(entityId, signal), [entityId]);
  const loadHealth = useCallback((signal) => fetchBiometricHealth(entityId, signal), [entityId]);
  const { data: rows, reload } = useApiData(loadList);
  const { data: health } = useApiData(loadHealth);
  const devices = health?.devices ?? [];
  const [deviceId, setDeviceId] = useState('');
  const [fromAt, setFromAt] = useState(`${localToday()}T00:00`);
  const [toAt, setToAt] = useState(`${localToday()}T23:59`);
  const [flash, setFlash] = useState(null);
  const [busy, setBusy] = useState(false);
  const chosen = deviceId || (devices[0] ? String(devices[0].id) : '');

  const submit = async () => {
    setBusy(true);
    setFlash(null);
    try {
      const { message } = await requestRecovery({ deviceId: Number(chosen), fromAt: toIso(fromAt), toAt: toIso(toAt) });
      setFlash({ tone: 'success', message });
      reload();
    } catch (err) {
      setFlash({ tone: 'error', message: err.fieldErrors?.toAt ?? err.message });
    }
    setBusy(false);
  };

  return (
    <Panel
      title="Re-read a period"
      description="After a power cut or network problem: the collector reads that period from the device again. Scans already received are not doubled."
      icon={RotateCcw}
      bodyClassName=""
    >
      {canManage && devices.length > 0 && (
        <div className="flex flex-col gap-3 border-b border-line p-4">
          {flash && <Alert tone={flash.tone}>{flash.message}</Alert>}
          <FormGrid>
            <SelectField
              label="Device"
              value={chosen}
              onChange={(e) => setDeviceId(e.target.value)}
              options={devices.map((d) => ({ value: String(d.id), label: `${d.name} (${d.code})` }))}
            />
            <TextField
              label="From (India time)"
              type="datetime-local"
              value={fromAt}
              onChange={(e) => setFromAt(e.target.value)}
            />
            <TextField
              label="To (India time)"
              type="datetime-local"
              value={toAt}
              onChange={(e) => setToAt(e.target.value)}
            />
          </FormGrid>
          <div>
            <Button icon={RotateCcw} onClick={submit} loading={busy}>
              Queue the re-read
            </Button>
          </div>
        </div>
      )}
      {rows && rows.length === 0 && <p className="p-4 text-ink-muted">No re-reads yet.</p>}
      {rows && rows.length > 0 && (
        <Table stack>
          <TableHead>
            <Th>Device</Th>
            <Th>Period</Th>
            <Th>Status</Th>
            <Th>Result</Th>
            <Th>Asked by</Th>
          </TableHead>
          <TableBody>
            {rows.map((r) => (
              <Tr key={r.id}>
                <Td>
                  <CodeChip>{r.device.code}</CodeChip>
                </Td>
                <Td className="text-ink-muted">
                  {formatDateTime(r.fromAt)} – {formatDateTime(r.toAt)}
                </Td>
                <Td>
                  <Badge tone={RECOVERY[r.status].tone}>{RECOVERY[r.status].label}</Badge>
                </Td>
                <Td className="text-small text-ink-muted">
                  {r.result
                    ? (r.result.error ??
                      `${r.result.scanned ?? 0} read, ${r.result.sent ?? 0} sent${r.result.skipped ? `, ${r.result.skipped} skipped` : ''}`)
                    : '—'}
                </Td>
                <Td className="text-ink-muted">
                  {r.requestedBy ?? '—'} · {formatDateTime(r.createdAt)}
                </Td>
              </Tr>
            ))}
          </TableBody>
        </Table>
      )}
    </Panel>
  );
}

function Batches({ entityId }) {
  const load = useCallback(
    (signal) => listBatches({ entityId, from: monthStart(), to: localToday(), limit: 20 }, signal),
    [entityId],
  );
  const { data: rows } = useApiData(load);
  return (
    <Panel title="Recent uploads" description="The last 20 uploads this month." icon={History} bodyClassName="">
      {!rows && <Spinner className="p-4" />}
      {rows && rows.length === 0 && <p className="p-4 text-ink-muted">No uploads this month.</p>}
      {rows && rows.length > 0 && (
        <Table stack>
          <TableHead>
            <Th>Received</Th>
            <Th>Collector</Th>
            <Th>Scans</Th>
            <Th>New</Th>
            <Th>Already had</Th>
            <Th>Not mapped</Th>
            <Th>Invalid / failed</Th>
          </TableHead>
          <TableBody>
            {rows.map((b) => (
              <Tr key={b.id}>
                <Td className="whitespace-nowrap text-ink">{formatDateTime(b.receivedAt)}</Td>
                <Td className="font-mono text-ink-muted">{b.collector}</Td>
                {[b.records, b.accepted, b.duplicate, b.unmapped].map((n, i) => (
                  <Td key={i} className="font-mono text-ink tabular-nums">
                    {n}
                  </Td>
                ))}
                <Td
                  className={`font-mono tabular-nums ${b.invalid + b.failed > 0 ? 'text-danger-text' : 'text-ink-muted'}`}
                >
                  {b.invalid} / {b.failed}
                </Td>
              </Tr>
            ))}
          </TableBody>
        </Table>
      )}
    </Panel>
  );
}

function SettingsAndReport({ entityId, canManage }) {
  const { data: settings, setData } = useApiData(loadSettings);
  const [minutes, setMinutes] = useState(null);
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(localToday());
  const [flash, setFlash] = useState(null);
  const value = minutes ?? (settings ? String(settings.repeatMinutes) : '');
  const save = async () => {
    setFlash(null);
    try {
      const { data, message } = await saveBiometricSettings({ repeatMinutes: Number(value) });
      setData(data);
      setFlash({ tone: 'success', message });
    } catch (err) {
      setFlash({ tone: 'error', message: err.fieldErrors?.repeatMinutes ?? err.message });
    }
  };
  const download = async () => {
    setFlash(null);
    try {
      await downloadSyncReport({ entityId, from, to });
    } catch (err) {
      setFlash({ tone: 'error', message: err.message });
    }
  };
  return (
    <Panel title="Settings and report" icon={Settings2}>
      <div className="flex flex-col gap-4">
        {flash && <Alert tone={flash.tone}>{flash.message}</Alert>}
        <FormGrid>
          <TextField
            label="Repeat window (minutes)"
            type="number"
            min={0}
            max={30}
            value={value}
            onChange={(e) => setMinutes(e.target.value)}
            disabled={!canManage}
            hint="A second scan of the same person on the same device within this time is kept but not used. 0 = off."
          />
          <TextField label="Report from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          <TextField label="Report to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </FormGrid>
        {settings && (
          <p className="text-small text-ink-muted">
            Collectors send every {settings.batchSeconds} s (at the latest after {settings.maxWaitSeconds} s), up to{' '}
            {settings.maxRecords} scans at a time.
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          {canManage && (
            <Button icon={Save} onClick={save}>
              Save settings
            </Button>
          )}
          <Button variant="secondary" icon={Download} onClick={download}>
            Download sync report
          </Button>
        </div>
      </div>
    </Panel>
  );
}
