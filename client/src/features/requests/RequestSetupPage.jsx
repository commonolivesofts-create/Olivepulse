import { useCallback, useState } from 'react';
import { Navigate, useParams } from 'react-router';
import { ArrowDown, ArrowUp, Ban, Pencil, Plus, Save, Trash2, UserRoundCheck } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Checkbox } from '../../components/ui/Checkbox.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { FormGrid } from '../../components/ui/FormGrid.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { SearchSelect } from '../../components/ui/SearchSelect.jsx';
import { FilterSelect, SelectField } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { CodeChip, Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { Tabs } from '../../components/ui/Tabs.jsx';
import { TextAreaField } from '../../components/ui/TextAreaField.jsx';
import { TextButton } from '../../components/ui/TextButton.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDate } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import { EntitySwitcher } from '../hrms/EntitySwitcher.jsx';
import { useActiveEntity } from '../hrms/useActiveEntity.js';
import {
  createDelegation,
  createRequestType,
  fetchApprovalSteps,
  fetchApproverCandidates,
  listDelegations,
  listRequestTypes,
  revokeDelegation,
  saveApprovalSteps,
  updateRequestType,
} from './requestsApi.js';
import { APPROVER_LABELS, DELEGATION_STATES, KIND_LABELS } from './requestLabels.js';

const TABS = [
  { tab: 'types', title: 'Request types', permission: 'request_setup.view' },
  { tab: 'approvals', title: 'Approval steps', permission: 'request_setup.view' },
  { tab: 'delegations', title: 'Delegations', permission: ['approval_delegations.manage_own', 'request_setup.manage'] },
];

/** /hrms/request-setup/:tab — request types, approval steps and delegation (Stage 12A, rows 21, 126, 128). */
export function RequestSetupPage() {
  const { tab } = useParams();
  const { hasPermission } = useAuth();
  const allowed = TABS.filter((t) => [t.permission].flat().some((p) => hasPermission(p)));
  const current = allowed.find((t) => t.tab === tab);
  useDocumentTitle(current?.title ?? 'Request setup');
  if (!current) return allowed[0] ? <Navigate to={`/hrms/request-setup/${allowed[0].tab}`} replace /> : null;
  return (
    <>
      <PageHeader
        eyebrow="HRMS · Requests"
        title="Request setup"
        description="Which requests people can make, who approves them, and who decides while an approver is away."
      />
      <Tabs
        label="Request setup"
        items={allowed.map((t) => ({ to: `/hrms/request-setup/${t.tab}`, label: t.title }))}
        className="mb-4"
      />
      {tab === 'types' && <TypesTab canManage={hasPermission('request_setup.manage')} />}
      {tab === 'approvals' && <StepsTab canManage={hasPermission('request_setup.manage')} />}
      {tab === 'delegations' && <DelegationsTab managesAll={hasPermission('request_setup.manage')} />}
    </>
  );
}

/* ---------------- Request types ---------------- */

function TypesTab({ canManage }) {
  const load = useCallback((signal) => listRequestTypes({}, signal), []);
  const { data, error, loading, reload } = useApiData(load);
  const [dialog, setDialog] = useState(null);
  const [flash, setFlash] = useState(null);
  return (
    <Panel
      title="Request types"
      description="Built-in types change attendance, shifts or leave when approved. Types you add are approved and recorded only."
      bodyClassName=""
      actions={
        canManage && (
          <Button icon={Plus} onClick={() => setDialog({})}>
            New type
          </Button>
        )
      }
    >
      <div className="flex flex-col gap-3 p-4 empty:hidden">
        {flash && <Alert tone="success">{flash}</Alert>}
        {error && <Alert tone="error">{error.message}</Alert>}
        {loading && !data && <Spinner />}
      </div>
      {data && (
        <Table stack>
          <TableHead>
            <Th>Code</Th>
            <Th>Name</Th>
            <Th>Kind</Th>
            <Th>Attachment</Th>
            <Th>Status</Th>
            <Th>
              <span className="sr-only">Actions</span>
            </Th>
          </TableHead>
          <TableBody>
            {data.map((t) => (
              <Tr key={t.id}>
                <Td>
                  <CodeChip>{t.code}</CodeChip>
                </Td>
                <Td className="font-medium text-ink">{t.name}</Td>
                <Td className="text-ink-muted">
                  {KIND_LABELS[t.kind]}
                  {t.isSystem && <span className="block text-caption">Built in</span>}
                </Td>
                <Td className="text-ink-muted">{t.needsAttachment ? 'Required' : 'Optional'}</Td>
                <Td>
                  <Badge tone={t.status === 'ACTIVE' ? 'success' : 'neutral'}>
                    {t.status === 'ACTIVE' ? 'Active' : 'Inactive'}
                  </Badge>
                </Td>
                <Td>
                  {canManage && (
                    <TextButton icon={Pencil} onClick={() => setDialog({ type: t })} label={`Edit ${t.name}`}>
                      Edit
                    </TextButton>
                  )}
                </Td>
              </Tr>
            ))}
          </TableBody>
        </Table>
      )}
      {dialog && (
        <TypeDialog
          type={dialog.type}
          onClose={() => setDialog(null)}
          onDone={(message) => {
            setDialog(null);
            setFlash(message);
            reload();
          }}
        />
      )}
    </Panel>
  );
}

function TypeDialog({ type, onClose, onDone }) {
  const [v, setV] = useState({
    code: type?.code ?? '',
    name: type?.name ?? '',
    needsAttachment: type?.needsAttachment ?? false,
    status: type?.status ?? 'ACTIVE',
  });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    setErrors({});
    setFormError(null);
    try {
      const result = type
        ? await updateRequestType(
            type.id,
            type.isSystem ? { name: v.name, needsAttachment: v.needsAttachment, status: v.status } : v,
          )
        : await createRequestType({ code: v.code, name: v.name, needsAttachment: v.needsAttachment });
      onDone(result.message);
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
      title={type ? `Edit ${type.name}` : 'New request type'}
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
          <TextField
            label="Code"
            value={v.code}
            onChange={(e) => setV((p) => ({ ...p, code: e.target.value }))}
            disabled={type?.isSystem}
            hint={type?.isSystem ? 'Built-in types keep their code.' : undefined}
            maxLength={20}
            error={errors.code}
          />
          <TextField
            label="Name"
            value={v.name}
            onChange={(e) => setV((p) => ({ ...p, name: e.target.value }))}
            maxLength={100}
            error={errors.name}
          />
          {type && (
            <SelectField
              label="Status"
              value={v.status}
              onChange={(e) => setV((p) => ({ ...p, status: e.target.value }))}
              options={[
                { value: 'ACTIVE', label: 'Active' },
                { value: 'INACTIVE', label: 'Inactive (no new requests)' },
              ]}
              error={errors.status}
            />
          )}
        </FormGrid>
        <Checkbox
          checked={v.needsAttachment}
          onChange={(checked) => setV((p) => ({ ...p, needsAttachment: checked }))}
          label="An attachment is required"
        />
      </div>
    </Dialog>
  );
}

/* ---------------- Approval steps ---------------- */

const usePeople = () => {
  const load = useCallback((signal) => fetchApproverCandidates(signal), []);
  return useApiData(load).data ?? [];
};

function StepsTab({ canManage }) {
  const { context, entityId, setEntityId, error: entityError } = useActiveEntity();
  const typesLoad = useCallback((signal) => listRequestTypes({ status: 'ACTIVE' }, signal), []);
  const types = useApiData(typesLoad).data ?? [];
  const [typeId, setTypeId] = useState('');
  const chosenType = typeId || (types[0] ? String(types[0].id) : '');
  return (
    <>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <EntitySwitcher context={context} entityId={entityId} onChange={setEntityId} />
        <FilterSelect
          label="Request type"
          value={chosenType}
          onChange={setTypeId}
          options={types.map((t) => ({ value: String(t.id), label: t.name }))}
        />
      </div>
      {entityError && <Alert tone="error">{entityError.message}</Alert>}
      {entityId && chosenType && (
        <StepsEditor
          key={`${entityId}-${chosenType}`}
          entityId={entityId}
          requestTypeId={chosenType}
          canManage={canManage}
        />
      )}
    </>
  );
}

function StepsEditor({ entityId, requestTypeId, canManage }) {
  const load = useCallback(
    (signal) => fetchApprovalSteps({ entityId, requestTypeId }, signal),
    [entityId, requestTypeId],
  );
  const { data, error, loading } = useApiData(load);
  const people = usePeople();
  const [steps, setSteps] = useState(null);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const list =
    steps ??
    data?.steps.map((s) => ({
      approverKind: s.approverKind,
      approverRoleCode: s.approverRoleCode ?? 'MANAGER',
      approverEmployeeId: s.approverEmployee ? String(s.approverEmployee.id) : '',
    })) ??
    [];
  const change = (i, patch) => setSteps(list.map((s, k) => (k === i ? { ...s, ...patch } : s)));
  const move = (i, d) => {
    const next = [...list];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    setSteps(next);
  };
  const save = async () => {
    setSaving(true);
    setErrors({});
    setFormError(null);
    setMessage(null);
    try {
      const result = await saveApprovalSteps({
        entityId: Number(entityId),
        requestTypeId: Number(requestTypeId),
        steps: list.map((s) => ({
          approverKind: s.approverKind,
          approverRoleCode: s.approverKind === 'ROLE' ? s.approverRoleCode : null,
          approverEmployeeId:
            s.approverKind === 'EMPLOYEE' && s.approverEmployeeId ? Number(s.approverEmployeeId) : null,
        })),
      });
      setSteps(null);
      setMessage(result.message);
    } catch (err) {
      setErrors(err.fieldErrors ?? {});
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };
  if (error) return <Alert tone="error">{error.message}</Alert>;
  if (loading && !data) return <Spinner />;
  return (
    <Panel
      title={`Approval steps · ${data.requestType.name}`}
      description="Each step must approve, in order. Without steps the reporting manager approves; people without a manager go to an Admin."
      icon={UserRoundCheck}
      actions={
        canManage && (
          <Button icon={Save} onClick={save} loading={saving} disabled={steps === null}>
            Save steps
          </Button>
        )
      }
    >
      <div className="flex flex-col gap-3">
        {message && <Alert tone="success">{message}</Alert>}
        {formError && <Alert tone="error">{formError}</Alert>}
        {list.length === 0 && (
          <p className="text-small text-ink-muted">No steps: the reporting manager approves (default).</p>
        )}
        {list.map((s, i) => (
          <div
            key={i}
            className="flex flex-wrap items-end gap-3 rounded-xl border border-glass-line bg-surface-alt/40 p-3"
          >
            <span className="font-mono text-small text-ink-muted">Step {i + 1}</span>
            <SelectField
              label="Approver"
              value={s.approverKind}
              onChange={(e) => change(i, { approverKind: e.target.value })}
              options={Object.entries(APPROVER_LABELS).map(([value, label]) => ({ value, label }))}
              disabled={!canManage}
              error={errors[`steps.${i}.approverKind`]}
            />
            {s.approverKind === 'ROLE' && (
              <SelectField
                label="Role"
                value={s.approverRoleCode}
                onChange={(e) => change(i, { approverRoleCode: e.target.value })}
                options={[
                  { value: 'MANAGER', label: 'Any Manager over the person' },
                  { value: 'ADMIN', label: 'Any Admin' },
                ]}
                disabled={!canManage}
                error={errors[`steps.${i}.approverRoleCode`]}
              />
            )}
            {s.approverKind === 'EMPLOYEE' && (
              <SearchSelect
                label="Person"
                value={s.approverEmployeeId}
                onChange={(value) => change(i, { approverEmployeeId: value })}
                groups={[
                  {
                    options: people.map((p) => ({
                      value: String(p.id),
                      label: p.displayName,
                      description: p.employeeCode,
                    })),
                  },
                ]}
                disabled={!canManage}
                error={errors[`steps.${i}.approverEmployeeId`]}
              />
            )}
            {canManage && (
              <div className="flex gap-2">
                {i > 0 && (
                  <TextButton icon={ArrowUp} onClick={() => move(i, -1)} label={`Move step ${i + 1} up`}>
                    Up
                  </TextButton>
                )}
                {i < list.length - 1 && (
                  <TextButton icon={ArrowDown} onClick={() => move(i, 1)} label={`Move step ${i + 1} down`}>
                    Down
                  </TextButton>
                )}
                <TextButton
                  icon={Trash2}
                  onClick={() => setSteps(list.filter((_, k) => k !== i))}
                  label={`Remove step ${i + 1}`}
                >
                  Remove
                </TextButton>
              </div>
            )}
          </div>
        ))}
        {canManage && list.length < 5 && (
          <div>
            <Button
              variant="secondary"
              icon={Plus}
              onClick={() =>
                setSteps([
                  ...list,
                  { approverKind: 'REPORTING_MANAGER', approverRoleCode: 'MANAGER', approverEmployeeId: '' },
                ])
              }
            >
              Add step
            </Button>
          </div>
        )}
      </div>
    </Panel>
  );
}

/* ---------------- Delegations ---------------- */

function DelegationsTab({ managesAll }) {
  const load = useCallback((signal) => listDelegations(signal), []);
  const { data, error, loading, reload } = useApiData(load);
  const { me } = useAuth();
  const [adding, setAdding] = useState(false);
  const [flash, setFlash] = useState(null);
  const [actionError, setActionError] = useState(null);
  const revoke = async (d) => {
    setActionError(null);
    try {
      setFlash((await revokeDelegation(d.id)).message);
      reload();
    } catch (err) {
      setActionError(err.message);
    }
  };
  return (
    <Panel
      title="Delegations"
      description="While a delegation is active, the delegate decides the requests waiting for the person who delegated. Nobody decides their own request."
      bodyClassName=""
      actions={
        <Button icon={Plus} onClick={() => setAdding(true)}>
          Delegate approvals
        </Button>
      }
    >
      <div className="flex flex-col gap-3 p-4 empty:hidden">
        {flash && <Alert tone="success">{flash}</Alert>}
        {(error || actionError) && <Alert tone="error">{error?.message ?? actionError}</Alert>}
        {loading && !data && <Spinner />}
      </div>
      {data && data.length === 0 && (
        <EmptyState icon={UserRoundCheck} title="No delegations">
          Delegate your approvals before you go on leave.
        </EmptyState>
      )}
      {data && data.length > 0 && (
        <Table stack>
          <TableHead>
            <Th>From</Th>
            <Th>To</Th>
            <Th>Dates</Th>
            <Th>Requests</Th>
            <Th>Status</Th>
            <Th>
              <span className="sr-only">Actions</span>
            </Th>
          </TableHead>
          <TableBody>
            {data.map((d) => (
              <Tr key={d.id}>
                <Td className="font-medium text-ink">{d.delegator.displayName}</Td>
                <Td>{d.delegate.displayName}</Td>
                <Td className="whitespace-nowrap text-ink-muted">
                  {formatDate(d.fromDate)} – {formatDate(d.toDate)}
                </Td>
                <Td className="text-ink-muted">
                  {d.requestType?.name ?? 'All types'}
                  <span className="block text-caption">{d.reason}</span>
                </Td>
                <Td>
                  <Badge tone={DELEGATION_STATES[d.state].tone}>{DELEGATION_STATES[d.state].label}</Badge>
                </Td>
                <Td>
                  {(d.state === 'ACTIVE' || d.state === 'UPCOMING') &&
                    (managesAll || d.delegator.id === me?.employee?.id) && (
                      <TextButton
                        icon={Ban}
                        onClick={() => revoke(d)}
                        label={`Revoke delegation to ${d.delegate.displayName}`}
                      >
                        Revoke
                      </TextButton>
                    )}
                </Td>
              </Tr>
            ))}
          </TableBody>
        </Table>
      )}
      {adding && (
        <DelegationDialog
          managesAll={managesAll}
          onClose={() => setAdding(false)}
          onDone={(message) => {
            setAdding(false);
            setFlash(message);
            reload();
          }}
        />
      )}
    </Panel>
  );
}

function DelegationDialog({ managesAll, onClose, onDone }) {
  const people = usePeople();
  const typesLoad = useCallback((signal) => listRequestTypes({ status: 'ACTIVE' }, signal), []);
  const types = useApiData(typesLoad).data ?? [];
  const [v, setV] = useState({
    delegatorEmployeeId: '',
    delegateEmployeeId: '',
    fromDate: '',
    toDate: '',
    requestTypeId: '',
    reason: '',
  });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const set = (field) => (e) => setV((p) => ({ ...p, [field]: e.target.value }));
  const options = [
    { options: people.map((p) => ({ value: String(p.id), label: p.displayName, description: p.employeeCode })) },
  ];
  const save = async () => {
    setSaving(true);
    setErrors({});
    setFormError(null);
    try {
      const body = {
        delegateEmployeeId: Number(v.delegateEmployeeId) || undefined,
        fromDate: v.fromDate,
        toDate: v.toDate,
        requestTypeId: v.requestTypeId ? Number(v.requestTypeId) : null,
        reason: v.reason,
      };
      if (v.delegatorEmployeeId) body.delegatorEmployeeId = Number(v.delegatorEmployeeId);
      onDone((await createDelegation(body)).message);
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
      title="Delegate approvals"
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
          {managesAll && (
            <SearchSelect
              label="Approver who is away (empty = me)"
              value={v.delegatorEmployeeId}
              onChange={(value) => setV((p) => ({ ...p, delegatorEmployeeId: value }))}
              groups={options}
              error={errors.delegatorEmployeeId}
            />
          )}
          <SearchSelect
            label="Decides instead"
            value={v.delegateEmployeeId}
            onChange={(value) => setV((p) => ({ ...p, delegateEmployeeId: value }))}
            groups={options}
            error={errors.delegateEmployeeId}
          />
          <TextField label="From" type="date" value={v.fromDate} onChange={set('fromDate')} error={errors.fromDate} />
          <TextField label="To" type="date" value={v.toDate} onChange={set('toDate')} error={errors.toDate} />
          <SelectField
            label="Requests"
            value={v.requestTypeId}
            onChange={set('requestTypeId')}
            options={[
              { value: '', label: 'All request types' },
              ...types.map((t) => ({ value: String(t.id), label: t.name })),
            ]}
            error={errors.requestTypeId}
          />
        </FormGrid>
        <TextAreaField label="Reason" value={v.reason} onChange={set('reason')} maxLength={500} error={errors.reason} />
      </div>
    </Dialog>
  );
}
