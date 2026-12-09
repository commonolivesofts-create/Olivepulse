import { useCallback, useState } from 'react';
import {
  Building2,
  CalendarX,
  Copy,
  Fingerprint,
  KeyRound,
  Pencil,
  Plus,
  Save,
  Server,
  ShieldOff,
  Users,
} from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Checkbox } from '../../components/ui/Checkbox.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { FormGrid } from '../../components/ui/FormGrid.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { SettingsLayout } from '../../components/ui/SettingsLayout.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { SearchSelect } from '../../components/ui/SearchSelect.jsx';
import { SelectField } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { CodeChip, Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDate, formatDateTime } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import { EntitySwitcher } from '../hrms/EntitySwitcher.jsx';
import { RawPunchesPanel } from './RawPunchesPanel.jsx';
import { fetchEntityEmployees } from '../hrms/hrmsApi.js';
import { localToday } from '../hrms/hrmsLabels.js';
import { useActiveEntity } from '../hrms/useActiveEntity.js';
import {
  createCollector,
  fetchBiometricHealth,
  createDevice,
  createMapping,
  endMapping,
  listCollectors,
  listDevices,
  listMappings,
  revokeCollector,
  rotateCollectorKey,
  setDeviceEntities,
  updateDevice,
} from './biometricApi.js';

const loadCollectors = (signal) => listCollectors(signal);

/** 'YYYY-MM-DDTHH:MM' (local input) → ISO with the India offset; the go-live instant of a device (row 85). */
const toIso = (local) => (local ? `${local}:00+05:30` : null);
const toLocalInput = (iso) => {
  if (!iso) return '';
  const d = new Date(new Date(iso).getTime() + 330 * 60000);
  return d.toISOString().slice(0, 16);
};

/** /hrms/biometric — collectors, devices and employee device IDs (spreadsheet rows 32, 59, 60, 85). */
/** Stage 21F: device states as the mockup shows them (dot + word), from /biometric/health. */
const DEVICE_STATE = {
  CONNECTED: { label: 'Connected', dot: 'bg-success', text: 'text-success-text', icon: 'text-primary' },
  DISCONNECTED: { label: 'Disconnected', dot: 'bg-danger', text: 'text-danger-text', icon: 'text-danger-text' },
  UNKNOWN: { label: 'Collector offline', dot: 'bg-warning', text: 'text-warning-text', icon: 'text-ink-muted' },
  INACTIVE: { label: 'Inactive', dot: 'bg-ink-faint', text: 'text-ink-muted', icon: 'text-ink-faint' },
};

/** A settings-layout anchor around a panel, so the section menu can jump to it. */
function Anchor({ id, children }) {
  return (
    <div id={id} tabIndex={-1} className="scroll-mt-[130px] outline-none">
      {children}
    </div>
  );
}

export function BiometricPage() {
  useDocumentTitle('Biometric devices');
  const { hasPermission } = useAuth();
  const canManage = hasPermission('biometric.manage');
  const canViewRaw = hasPermission('biometric.view_raw');
  const { context, entityId, setEntityId, error } = useActiveEntity();
  const { data: collectors, reload: reloadCollectors } = useApiData(loadCollectors);
  const [version, setVersion] = useState(0);

  return (
    <>
      <PageHeader
        eyebrow="HRMS · Attendance"
        title="Biometric devices"
        description="Each site has a collector PC that reads its fingerprint devices and sends the punches. Map each person's user ID on the device to them."
        actions={<EntitySwitcher context={context} entityId={entityId} onChange={setEntityId} />}
      />
      {error && <Alert tone="error">{error.message}</Alert>}
      <SettingsLayout
        sections={[
          { id: 'collectors', label: 'Collectors', icon: 'dns' },
          ...(entityId
            ? [
                { id: 'devices', label: 'Devices', icon: 'fingerprint' },
                { id: 'mappings', label: 'Mappings', icon: 'badge' },
                ...(canViewRaw ? [{ id: 'raw-punches', label: 'Raw punches', icon: 'receipt_long' }] : []),
              ]
            : []),
        ]}
      >
        <Anchor id="collectors">
          <Collectors rows={collectors} canManage={canManage} onChanged={reloadCollectors} />
        </Anchor>
        {entityId && (
          <>
            <Anchor id="devices">
              <Devices
                key={`d-${entityId}-${version}`}
                entityId={entityId}
                entities={context?.entities ?? []}
                collectors={collectors ?? []}
                canManage={canManage}
                onChanged={() => setVersion((v) => v + 1)}
              />
            </Anchor>
            <Anchor id="mappings">
              <Mappings key={`m-${entityId}-${version}`} entityId={entityId} canManage={canManage} />
            </Anchor>
            {canViewRaw && (
              <Anchor id="raw-punches">
                <RawPunchesPanel key={`r-${entityId}`} entityId={entityId} canManage={canManage} />
              </Anchor>
            )}
          </>
        )}
      </SettingsLayout>
    </>
  );
}

function KeyDialog({ shown, onClose }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shown.key);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Key for ${shown.code}`}
      description="Copy this key into the collector's settings now. It is shown only this once; if it is lost, make a new key."
      footer={
        <>
          <Button variant="secondary" icon={Copy} onClick={copy}>
            {copied ? 'Copied' : 'Copy'}
          </Button>
          <Button onClick={onClose}>Done</Button>
        </>
      }
    >
      <p className="rounded-lg border border-line bg-surface-alt p-3 font-mono text-small break-all text-ink select-all">
        {shown.key}
      </p>
    </Dialog>
  );
}

function Collectors({ rows, canManage, onChanged }) {
  const [adding, setAdding] = useState(false);
  const [shown, setShown] = useState(null);
  const [flash, setFlash] = useState(null);
  const [busy, setBusy] = useState(null);

  const act = async (key, action, showKey) => {
    setBusy(key);
    setFlash(null);
    try {
      const { data, message } = await action();
      if (showKey) setShown({ code: data.collector.code, key: data.key });
      setFlash({ tone: 'success', message });
      onChanged();
    } catch (err) {
      setFlash({ tone: 'error', message: err.message });
    }
    setBusy(null);
  };

  return (
    <Panel
      title="Collectors"
      description="One per site PC. The key lets that PC send punches; revoke it if the PC is lost."
      icon={Server}
      bodyClassName=""
      actions={
        canManage && (
          <Button icon={Plus} onClick={() => setAdding(true)}>
            New collector
          </Button>
        )
      }
    >
      {flash && (
        <Alert tone={flash.tone} className="m-3">
          {flash.message}
        </Alert>
      )}
      {!rows && <Spinner className="p-4" />}
      {rows && rows.length === 0 && <EmptyState icon={Server} title="No collectors yet" />}
      {rows && rows.length > 0 && (
        <Table stack>
          <TableHead>
            <Th>Collector</Th>
            <Th>Key</Th>
            <Th>Devices</Th>
            <Th>Last heard from</Th>
            <Th>Status</Th>
            {canManage && <Th>Actions</Th>}
          </TableHead>
          <TableBody>
            {rows.map((c) => (
              <Tr key={c.id}>
                <Td>
                  <span className="font-medium text-ink">{c.machineLabel}</span> <CodeChip>{c.code}</CodeChip>
                </Td>
                <Td className="font-mono text-ink-muted">…{c.credentialHint}</Td>
                <Td className="font-mono text-ink tabular-nums">{c.deviceCount}</Td>
                <Td className="text-ink-muted">{c.lastHeartbeatAt ? formatDateTime(c.lastHeartbeatAt) : 'Never'}</Td>
                <Td>
                  <Badge tone={c.status === 'ACTIVE' ? 'success' : 'danger'}>
                    {c.status === 'ACTIVE' ? 'Active' : 'Revoked'}
                  </Badge>
                </Td>
                {canManage && (
                  <Td>
                    <span className="flex flex-wrap gap-1">
                      <Button
                        variant="ghost"
                        icon={KeyRound}
                        loading={busy === `rotate-${c.id}`}
                        onClick={() => act(`rotate-${c.id}`, () => rotateCollectorKey(c.id), true)}
                      >
                        New key
                      </Button>
                      {c.status === 'ACTIVE' && (
                        <Button
                          variant="ghost"
                          icon={ShieldOff}
                          loading={busy === `revoke-${c.id}`}
                          onClick={() => act(`revoke-${c.id}`, () => revokeCollector(c.id))}
                        >
                          Revoke
                        </Button>
                      )}
                    </span>
                  </Td>
                )}
              </Tr>
            ))}
          </TableBody>
        </Table>
      )}
      {adding && (
        <NewCollectorDialog
          onClose={() => setAdding(false)}
          onCreated={(data, message) => {
            setAdding(false);
            setShown({ code: data.collector.code, key: data.key });
            setFlash({ tone: 'success', message });
            onChanged();
          }}
        />
      )}
      {shown && <KeyDialog shown={shown} onClose={() => setShown(null)} />}
    </Panel>
  );
}

function NewCollectorDialog({ onClose, onCreated }) {
  const [v, setV] = useState({ code: '', machineLabel: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    setErrors({});
    setFormError(null);
    try {
      const { data, message } = await createCollector(v);
      onCreated(data, message);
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
      title="New collector"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button icon={Save} onClick={save} loading={saving}>
            Create and show key
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {formError && <Alert tone="error">{formError}</Alert>}
        <FormGrid>
          <TextField
            label="Code"
            value={v.code}
            onChange={(e) => setV({ ...v, code: e.target.value })}
            error={errors.code}
            hint="e.g. OES-PC"
          />
          <TextField
            label="PC"
            value={v.machineLabel}
            onChange={(e) => setV({ ...v, machineLabel: e.target.value })}
            error={errors.machineLabel}
            hint="e.g. School office PC"
          />
        </FormGrid>
      </div>
    </Dialog>
  );
}

function Devices({ entityId, entities, collectors, canManage, onChanged }) {
  const load = useCallback((signal) => listDevices(entityId, signal), [entityId]);
  const { data: rows, error, loading } = useApiData(load);
  const loadHealth = useCallback((signal) => fetchBiometricHealth(entityId, signal), [entityId]);
  const health = useApiData(loadHealth);
  const stateOf = (id) => health.data?.devices?.find((h) => h.id === Number(id)) ?? null;
  const [editing, setEditing] = useState(null);
  const [sharing, setSharing] = useState(null);
  const [flash, setFlash] = useState(null);
  const saved = (message) => {
    setEditing(null);
    setSharing(null);
    setFlash({ tone: 'success', message });
    onChanged();
  };
  // Settings and sharing are changed from the owner entity; other entities see a shared device read-only.
  const isOwner = (d) => Number(d.entityId) === Number(entityId);
  return (
    <Panel
      title="Devices"
      description="Punches before a device's go-live moment are never used."
      icon={Fingerprint}
      bodyClassName=""
      actions={
        canManage &&
        collectors.some((c) => c.status === 'ACTIVE') && (
          <Button icon={Plus} onClick={() => setEditing('new')}>
            New device
          </Button>
        )
      }
    >
      {(flash || error) && (
        <Alert tone={flash?.tone ?? 'error'} className="m-3">
          {flash?.message ?? error.message}
        </Alert>
      )}
      {loading && !rows && <Spinner className="p-4" />}
      {rows && rows.length === 0 && (
        <EmptyState icon={Fingerprint} title="No devices in this entity">
          {collectors.length === 0 ? 'Create a collector first.' : 'Add the fingerprint devices of this entity.'}
        </EmptyState>
      )}
      {rows && rows.length > 0 && (
        <ul className="px-[22px] pb-2">
          {rows.map((d, i) => {
            const h = stateOf(d.id);
            const state = d.status !== 'ACTIVE' ? 'INACTIVE' : (h?.state ?? 'UNKNOWN');
            const look = DEVICE_STATE[state];
            const last = h?.lastConnectedAt ?? h?.lastEventAt ?? null;
            return (
              <li
                key={d.id}
                className="op-up grid grid-cols-[40px_minmax(0,1fr)] items-center gap-x-3.5 gap-y-2 border-t border-line py-3 first:border-t-0 md:grid-cols-[40px_minmax(0,1.4fr)_minmax(0,1fr)_130px_minmax(0,1fr)_auto]"
                style={{ animationDelay: `${i * 50}ms` }}
              >
                <span className={`flex size-10 items-center justify-center rounded-[12px] bg-surface-alt ${look.icon}`}>
                  <Fingerprint size={21} />
                </span>
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 text-[13.5px] font-semibold text-ink">
                    {d.name} <CodeChip>{d.code}</CodeChip>
                  </p>
                  <p className="mt-0.5 truncate text-[12px] text-ink-muted">
                    {d.locationLabel || `${d.ipAddress}:${d.port}`}
                    {(d.entities?.length ?? 0) > 1 && ` · serves ${d.entities.map((e) => e.code).join(', ')}`}
                  </p>
                </div>
                <span className="col-start-2 font-mono text-[11.5px] text-ink-faint md:col-start-auto">
                  {d.model} · {d.collector?.code}
                </span>
                <span
                  className={`col-start-2 flex items-center gap-2 text-[12px] font-semibold md:col-start-auto ${look.text}`}
                >
                  <span aria-hidden="true" className={`size-2 rounded-full ${look.dot}`} />
                  {look.label}
                </span>
                <span className="col-start-2 font-mono text-[11.5px] text-ink-faint md:col-start-auto">
                  {d.goLiveAt ? (last ? `Last contact ${formatDateTime(last)}` : 'No contact yet') : 'Not live yet'}
                </span>
                {canManage && (
                  <span className="col-start-2 flex gap-1 md:col-start-auto">
                    {isOwner(d) ? (
                      <>
                        <Button
                          variant="secondary"
                          icon={Pencil}
                          onClick={() => setEditing(d)}
                          aria-label={`Edit ${d.name}`}
                        >
                          Edit
                        </Button>
                        <Button
                          variant="ghost"
                          icon={Building2}
                          iconOnly
                          label={`Entities served by ${d.name}`}
                          onClick={() => setSharing(d)}
                        />
                      </>
                    ) : (
                      <span className="text-caption text-ink-muted">
                        Shared by {d.entities?.find((e) => e.owner)?.code ?? 'another entity'}
                      </span>
                    )}
                  </span>
                )}
                {h?.warnings?.length > 0 && state !== 'INACTIVE' && (
                  <p className="col-span-full text-[12px] text-warning-text md:col-start-2">{h.warnings[0]}</p>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {editing && (
        <DeviceDialog
          entityId={entityId}
          collectors={collectors}
          device={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={saved}
        />
      )}
      {sharing && (
        <DeviceEntitiesDialog device={sharing} entities={entities} onClose={() => setSharing(null)} onSaved={saved} />
      )}
    </Panel>
  );
}

/** The entities a shared device serves. The owner entity is always included; all must share its timezone. */
function DeviceEntitiesDialog({ device, entities, onClose, onSaved }) {
  const [chosen, setChosen] = useState(() => new Set((device.entities ?? []).map((e) => Number(e.id))));
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const toggle = (id) => (on) =>
    setChosen((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  const save = async () => {
    setSaving(true);
    setFormError(null);
    try {
      const entityIds = [...chosen].filter((id) => id !== Number(device.entityId));
      const { message } = await setDeviceEntities(device.id, { entityIds });
      onSaved(message);
    } catch (err) {
      setFormError(err.message);
      setSaving(false);
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Entities served by ${device.name}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button icon={Save} onClick={save} loading={saving}>
            Save
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {formError && <Alert tone="error">{formError}</Alert>}
        <p className="text-body text-ink-muted">
          People of every chosen entity can be mapped on this device. Each punch is counted in the entity the person
          works for that day; when that is unclear, it is kept for review.
        </p>
        <div className="flex flex-col gap-2">
          {entities.map((e) => {
            const owner = Number(e.id) === Number(device.entityId);
            return (
              <Checkbox
                key={e.id}
                label={`${e.name} (${e.code})`}
                checked={owner || chosen.has(Number(e.id))}
                onChange={toggle(Number(e.id))}
                locked={owner}
                lockedReason="The owner entity always uses its device."
              />
            );
          })}
        </div>
      </div>
    </Dialog>
  );
}

function DeviceDialog({ entityId, collectors, device, onClose, onSaved }) {
  const [v, setV] = useState(
    device
      ? {
          collectorId: String(device.collector?.id ?? ''),
          code: device.code,
          name: device.name,
          model: device.model,
          serialNo: device.serialNo ?? '',
          ipAddress: device.ipAddress,
          port: String(device.port),
          locationLabel: device.locationLabel ?? '',
          goLiveAt: toLocalInput(device.goLiveAt),
          status: device.status,
        }
      : {
          collectorId: String(collectors.find((c) => c.status === 'ACTIVE')?.id ?? ''),
          code: '',
          name: '',
          model: '',
          serialNo: '',
          ipAddress: '',
          port: '4370',
          locationLabel: '',
          goLiveAt: '',
          status: 'ACTIVE',
        },
  );
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const set = (field) => (e) => setV((p) => ({ ...p, [field]: e.target.value }));
  const save = async () => {
    setSaving(true);
    setErrors({});
    setFormError(null);
    const body = {
      collectorId: Number(v.collectorId),
      code: v.code,
      name: v.name,
      model: v.model,
      serialNo: v.serialNo,
      ipAddress: v.ipAddress,
      port: Number(v.port) || 4370,
      locationLabel: v.locationLabel,
      goLiveAt: toIso(v.goLiveAt),
    };
    try {
      const { message } = device
        ? await updateDevice(device.id, { ...body, status: v.status })
        : await createDevice({ ...body, entityId: Number(entityId) });
      onSaved(message);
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
      title={device ? `Edit ${device.name}` : 'New device'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button icon={Save} onClick={save} loading={saving}>
            Save
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {formError && <Alert tone="error">{formError}</Alert>}
        <FormGrid>
          <TextField label="Name" value={v.name} onChange={set('name')} error={errors.name} hint="e.g. Main gate" />
          <TextField label="Code" value={v.code} onChange={set('code')} error={errors.code} hint="e.g. OES-GATE" />
          <TextField
            label="Model"
            value={v.model}
            onChange={set('model')}
            error={errors.model}
            hint="e.g. eSSL K90 Pro"
          />
          <TextField
            label="Serial number (optional)"
            value={v.serialNo}
            onChange={set('serialNo')}
            error={errors.serialNo}
          />
          <TextField
            label="IP address"
            value={v.ipAddress}
            onChange={set('ipAddress')}
            error={errors.ipAddress}
            hint="e.g. 192.168.1.201"
          />
          <TextField
            label="Port"
            type="number"
            value={v.port}
            onChange={set('port')}
            error={errors.port}
            hint="Usually 4370."
          />
          <SelectField
            label="Collector"
            value={v.collectorId}
            onChange={set('collectorId')}
            options={collectors.map((c) => ({ value: String(c.id), label: `${c.machineLabel} (${c.code})` }))}
            error={errors.collectorId}
          />
          <TextField
            label="Location (optional)"
            value={v.locationLabel}
            onChange={set('locationLabel')}
            error={errors.locationLabel}
          />
          <TextField
            label="Go-live (India time)"
            type="datetime-local"
            value={v.goLiveAt}
            onChange={set('goLiveAt')}
            error={errors.goLiveAt}
            hint="Punches before this moment are ignored. Empty = not live yet."
          />
          {device && (
            <SelectField
              label="Status"
              value={v.status}
              onChange={set('status')}
              options={[
                { value: 'ACTIVE', label: 'Active' },
                { value: 'INACTIVE', label: 'Inactive' },
              ]}
            />
          )}
        </FormGrid>
      </div>
    </Dialog>
  );
}

function Mappings({ entityId, canManage }) {
  const load = useCallback((signal) => listMappings({ entityId }, signal), [entityId]);
  const loadDevices = useCallback((signal) => listDevices(entityId, signal), [entityId]);
  const { data: rows, error, loading, reload } = useApiData(load);
  const { data: devices } = useApiData(loadDevices);
  const [adding, setAdding] = useState(false);
  const [ending, setEnding] = useState(null);
  const [flash, setFlash] = useState(null);
  const done = (message) => {
    setAdding(false);
    setEnding(null);
    setFlash({ tone: 'success', message });
    reload();
  };
  return (
    <Panel
      title="Employee device IDs"
      description="The user number of each person on each device. Punches of an unmapped number wait until it is mapped."
      icon={Users}
      bodyClassName=""
      actions={
        canManage &&
        devices?.length > 0 && (
          <Button icon={Plus} onClick={() => setAdding(true)}>
            Map a person
          </Button>
        )
      }
    >
      {(flash || error) && (
        <Alert tone={flash?.tone ?? 'error'} className="m-3">
          {flash?.message ?? error.message}
        </Alert>
      )}
      {loading && !rows && <Spinner className="p-4" />}
      {rows && rows.length === 0 && <EmptyState icon={Users} title="Nobody mapped yet" />}
      {rows && rows.length > 0 && (
        <Table stack>
          <TableHead>
            <Th>Person</Th>
            <Th>Device</Th>
            <Th>User ID on device</Th>
            <Th>From</Th>
            <Th>Until</Th>
            {canManage && <Th>End</Th>}
          </TableHead>
          <TableBody>
            {rows.map((m) => (
              <Tr key={m.id}>
                <Td>
                  <span className="font-medium text-ink">{m.employee.displayName}</span>
                  <span className="block text-caption text-ink-muted">{m.employee.employeeCode}</span>
                </Td>
                <Td className="text-ink-muted">
                  {m.device.name} <CodeChip>{m.device.code}</CodeChip>
                </Td>
                <Td className="font-mono text-ink">{m.deviceUserId}</Td>
                <Td className="whitespace-nowrap text-ink-muted">{formatDate(m.effectiveFrom)}</Td>
                <Td className="whitespace-nowrap text-ink-muted">
                  {m.effectiveTo ? formatDate(m.effectiveTo) : 'Open'}
                </Td>
                {canManage && (
                  <Td>
                    {!m.effectiveTo && (
                      <Button variant="ghost" icon={CalendarX} onClick={() => setEnding(m)}>
                        End
                      </Button>
                    )}
                  </Td>
                )}
              </Tr>
            ))}
          </TableBody>
        </Table>
      )}
      {adding && <MapDialog entityId={entityId} devices={devices} onClose={() => setAdding(false)} onSaved={done} />}
      {ending && <EndDialog mapping={ending} onClose={() => setEnding(null)} onSaved={done} />}
    </Panel>
  );
}

function MapDialog({ entityId, devices, onClose, onSaved }) {
  const loadPeople = useCallback((signal) => fetchEntityEmployees(entityId, signal), [entityId]);
  const { data: people } = useApiData(loadPeople);
  const [v, setV] = useState({
    deviceId: String(devices[0]?.id ?? ''),
    employeeId: '',
    deviceUserId: '',
    effectiveFrom: localToday(),
  });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    setErrors({});
    setFormError(null);
    try {
      const { message } = await createMapping({
        deviceId: Number(v.deviceId),
        employeeId: Number(v.employeeId),
        deviceUserId: v.deviceUserId,
        effectiveFrom: v.effectiveFrom,
      });
      onSaved(message);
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
      title="Map a person to a device user ID"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button icon={Save} onClick={save} loading={saving}>
            Save
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {formError && <Alert tone="error">{formError}</Alert>}
        <FormGrid>
          <SelectField
            label="Device"
            value={v.deviceId}
            onChange={(e) => setV({ ...v, deviceId: e.target.value })}
            options={devices.map((d) => ({ value: String(d.id), label: `${d.name} (${d.code})` }))}
          />
          <SearchSelect
            label="Person"
            value={v.employeeId}
            onChange={(employeeId) => setV({ ...v, employeeId })}
            groups={[
              {
                options: (people ?? []).map((p) => ({
                  value: String(p.id),
                  label: p.displayName,
                  description: p.employeeCode,
                })),
              },
            ]}
            placeholder="Search people of this entity…"
            error={errors.employeeId}
          />
          <TextField
            label="User ID on the device"
            value={v.deviceUserId}
            onChange={(e) => setV({ ...v, deviceUserId: e.target.value })}
            error={errors.deviceUserId}
            hint="The number the person was enrolled with on the device."
          />
          <TextField
            label="From"
            type="date"
            value={v.effectiveFrom}
            onChange={(e) => setV({ ...v, effectiveFrom: e.target.value })}
            error={errors.effectiveFrom}
          />
        </FormGrid>
      </div>
    </Dialog>
  );
}

function EndDialog({ mapping, onClose, onSaved }) {
  const [effectiveTo, setEffectiveTo] = useState(localToday());
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const { message } = await endMapping(mapping.id, effectiveTo);
      onSaved(message);
    } catch (err) {
      setError(err.fieldErrors?.effectiveTo ?? err.message);
      setSaving(false);
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={`End ${mapping.employee.displayName}'s ID ${mapping.deviceUserId}`}
      description="Punches up to this date still belong to this person; from the next day the ID is free."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button icon={CalendarX} onClick={save} loading={saving}>
            End mapping
          </Button>
        </>
      }
    >
      <TextField
        label="Last day"
        type="date"
        value={effectiveTo}
        onChange={(e) => setEffectiveTo(e.target.value)}
        error={error ?? undefined}
      />
    </Dialog>
  );
}
