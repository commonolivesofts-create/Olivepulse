import { useCallback, useState } from 'react';
import { CalendarPlus, Pencil, Plus, Save, Scale, Tags } from '../../components/ui/symbols.jsx';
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
import { SelectField } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { CodeChip, Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDate } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import { EntitySwitcher } from '../hrms/EntitySwitcher.jsx';
import { fetchEntityEmployees } from '../hrms/hrmsApi.js';
import { useActiveEntity } from '../hrms/useActiveEntity.js';
import {
  createLeavePolicy,
  createLeaveType,
  listLeavePolicies,
  listLeaveTypes,
  updateLeavePolicy,
  updateLeaveType,
} from './leaveApi.js';
import { ACCRUAL_CYCLES, currentYear, cycleLabel, days } from './leaveLabels.js';

const STATUSES = [
  { value: 'ACTIVE', label: 'Active' },
  { value: 'INACTIVE', label: 'Inactive' },
];
const num = (s) => (s === '' || s == null ? null : Number(s));
const text = (n) => (n == null ? '' : String(n));

/** /hrms/leave/setup — leave types and leave policies of the entity (spreadsheet rows 109–112). */
export function LeaveSetupPage() {
  useDocumentTitle('Leave setup');
  const { hasPermission } = useAuth();
  const { context, entityId, setEntityId, error } = useActiveEntity();
  const canManage = hasPermission('leave_setup.manage');
  const [version, setVersion] = useState(0);
  const [flash, setFlash] = useState(null);
  const saved = (message) => {
    setFlash({ tone: 'success', message });
    setVersion((v) => v + 1);
  };

  return (
    <>
      <PageHeader
        eyebrow="HRMS · Leave"
        title="Leave setup"
        description="The leave types of the entity and how many days people get. A personal policy wins over the entity policy."
        actions={<EntitySwitcher context={context} entityId={entityId} onChange={setEntityId} />}
      />
      {error && <Alert tone="error">{error.message}</Alert>}
      {flash && (
        <Alert tone={flash.tone} className="mb-4">
          {flash.message}
        </Alert>
      )}
      {entityId && (
        <div className="op-page" key={`${entityId}-${version}`}>
          <Types entityId={entityId} canManage={canManage} onSaved={saved} />
          <Policies entityId={entityId} canManage={canManage} onSaved={saved} />
        </div>
      )}
    </>
  );
}

function Types({ entityId, canManage, onSaved }) {
  const load = useCallback((signal) => listLeaveTypes(entityId, signal), [entityId]);
  const { data: rows, error, loading } = useApiData(load);
  const [editing, setEditing] = useState(null);
  return (
    <Panel
      title="Leave types"
      icon={Tags}
      bodyClassName=""
      actions={
        canManage && (
          <Button icon={Plus} onClick={() => setEditing('new')}>
            New leave type
          </Button>
        )
      }
    >
      {error && (
        <Alert tone="error" className="m-3">
          {error.message}
        </Alert>
      )}
      {loading && !rows && <Spinner className="p-4" />}
      {rows && rows.length === 0 && (
        <EmptyState icon={Tags} title="No leave types yet">
          Create the leave types of this entity, e.g. Casual, Sick, Earned and Leave without pay.
        </EmptyState>
      )}
      {rows && rows.length > 0 && (
        <Table stack>
          <TableHead>
            <Th>Leave type</Th>
            <Th>Paid</Th>
            <Th>Half days</Th>
            <Th>Weekly offs / holidays inside</Th>
            <Th>Negative balance</Th>
            <Th>Status</Th>
            {canManage && <Th>Edit</Th>}
          </TableHead>
          <TableBody>
            {rows.map((t) => (
              <Tr key={t.id}>
                <Td>
                  <span className="font-medium text-ink">{t.name}</span> <CodeChip>{t.code}</CodeChip>
                </Td>
                <Td className="text-ink-muted">{t.isPaid ? 'Paid' : 'Unpaid'}</Td>
                <Td className="text-ink-muted">{t.allowsHalfDay ? 'Allowed' : 'Not allowed'}</Td>
                <Td className="text-ink-muted">{t.countsNonWorkingDays ? 'Counted as leave' : 'Not counted'}</Td>
                <Td className="text-ink-muted">{t.allowNegativeBalance ? 'Allowed' : 'Not allowed'}</Td>
                <Td>
                  <Badge tone={t.status === 'ACTIVE' ? 'success' : 'neutral'}>
                    {t.status === 'ACTIVE' ? 'Active' : 'Inactive'}
                  </Badge>
                </Td>
                {canManage && (
                  <Td>
                    <Button
                      variant="ghost"
                      icon={Pencil}
                      iconOnly
                      label={`Edit ${t.name}`}
                      onClick={() => setEditing(t)}
                    />
                  </Td>
                )}
              </Tr>
            ))}
          </TableBody>
        </Table>
      )}
      {editing && (
        <TypeDialog
          entityId={entityId}
          type={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(message) => {
            setEditing(null);
            onSaved(message);
          }}
        />
      )}
    </Panel>
  );
}

function TypeDialog({ entityId, type, onClose, onSaved }) {
  const [v, setV] = useState(
    type ?? {
      code: '',
      name: '',
      isPaid: true,
      allowsHalfDay: true,
      countsNonWorkingDays: false,
      allowNegativeBalance: false,
      status: 'ACTIVE',
    },
  );
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const set = (field) => (e) => setV((p) => ({ ...p, [field]: e.target.value }));
  const flag = (field) => (checked) => setV((p) => ({ ...p, [field]: checked }));

  const save = async () => {
    setSaving(true);
    setErrors({});
    setFormError(null);
    const body = {
      code: v.code,
      name: v.name,
      isPaid: v.isPaid,
      allowsHalfDay: v.allowsHalfDay,
      countsNonWorkingDays: v.countsNonWorkingDays,
      allowNegativeBalance: v.allowNegativeBalance,
    };
    try {
      const { message } = type
        ? await updateLeaveType(type.id, { ...body, status: v.status })
        : await createLeaveType({ ...body, entityId: Number(entityId) });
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
      title={type ? `Edit ${type.name}` : 'New leave type'}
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
          <TextField label="Name" value={v.name} onChange={set('name')} error={errors.name} maxLength={100} />
          <TextField
            label="Code"
            value={v.code}
            onChange={set('code')}
            error={errors.code}
            maxLength={20}
            hint="e.g. CL"
          />
          {type && <SelectField label="Status" value={v.status} onChange={set('status')} options={STATUSES} />}
        </FormGrid>
        <Checkbox label="Paid leave" checked={v.isPaid} onChange={flag('isPaid')} />
        <Checkbox label="Half days allowed" checked={v.allowsHalfDay} onChange={flag('allowsHalfDay')} />
        <Checkbox
          label="Weekly offs and holidays inside a leave count as leave days"
          checked={v.countsNonWorkingDays}
          onChange={flag('countsNonWorkingDays')}
        />
        <Checkbox
          label="The balance may go below zero"
          checked={v.allowNegativeBalance}
          onChange={flag('allowNegativeBalance')}
        />
      </div>
    </Dialog>
  );
}

function Policies({ entityId, canManage, onSaved }) {
  const loadPolicies = useCallback((signal) => listLeavePolicies(entityId, signal), [entityId]);
  const loadTypes = useCallback((signal) => listLeaveTypes(entityId, signal), [entityId]);
  const { data: rows, error, loading } = useApiData(loadPolicies);
  const { data: types } = useApiData(loadTypes);
  const [editing, setEditing] = useState(null);
  return (
    <Panel
      title="Leave policies"
      description="Entitlement per year, how it is credited, the maximum and what carries into the next year."
      icon={Scale}
      bodyClassName=""
      actions={
        canManage &&
        types?.length > 0 && (
          <Button icon={CalendarPlus} onClick={() => setEditing('new')}>
            New policy
          </Button>
        )
      }
    >
      {error && (
        <Alert tone="error" className="m-3">
          {error.message}
        </Alert>
      )}
      {loading && !rows && <Spinner className="p-4" />}
      {rows && rows.length === 0 && (
        <EmptyState icon={Scale} title="No leave policies yet">
          Add a policy per leave type to give people their yearly days.
        </EmptyState>
      )}
      {rows && rows.length > 0 && (
        <Table stack>
          <TableHead>
            <Th>Leave type</Th>
            <Th>Applies to</Th>
            <Th>Days a year</Th>
            <Th>Credited</Th>
            <Th>Max / carry</Th>
            <Th>Valid</Th>
            <Th>Status</Th>
            {canManage && <Th>Edit</Th>}
          </TableHead>
          <TableBody>
            {rows.map((p) => (
              <Tr key={p.id}>
                <Td>
                  <span className="font-medium text-ink">{p.leaveType.name}</span>{' '}
                  <CodeChip>{p.leaveType.code}</CodeChip>
                </Td>
                <Td className="text-ink-muted">
                  {p.employee ? p.employee.displayName : 'Everyone in the entity'}
                  {p.isPaidOverride != null && (
                    <span className="block text-caption">
                      {p.isPaidOverride ? 'Paid for this person' : 'Unpaid for this person'}
                    </span>
                  )}
                </Td>
                <Td className="font-mono text-ink tabular-nums">{days(p.entitlementDays)}</Td>
                <Td className="text-ink-muted">{cycleLabel(p.accrualCycle)}</Td>
                <Td className="font-mono text-ink-muted tabular-nums">
                  {days(p.maxBalance)} / {p.carryForwardMax == null ? 'all' : days(p.carryForwardMax)}
                </Td>
                <Td className="whitespace-nowrap text-ink-muted">
                  {formatDate(p.effectiveFrom)} – {p.effectiveTo ? formatDate(p.effectiveTo) : 'open'}
                </Td>
                <Td>
                  <Badge tone={p.status === 'ACTIVE' ? 'success' : 'neutral'}>
                    {p.status === 'ACTIVE' ? 'Active' : 'Inactive'}
                  </Badge>
                </Td>
                {canManage && (
                  <Td>
                    <Button variant="ghost" icon={Pencil} iconOnly label="Edit policy" onClick={() => setEditing(p)} />
                  </Td>
                )}
              </Tr>
            ))}
          </TableBody>
        </Table>
      )}
      {editing && (
        <PolicyDialog
          entityId={entityId}
          types={(types ?? []).filter((t) => t.status === 'ACTIVE')}
          policy={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(message) => {
            setEditing(null);
            onSaved(message);
          }}
        />
      )}
    </Panel>
  );
}

function PolicyDialog({ entityId, types, policy, onClose, onSaved }) {
  const loadPeople = useCallback((signal) => fetchEntityEmployees(entityId, signal), [entityId]);
  const { data: people } = useApiData(loadPeople);
  const [v, setV] = useState(
    policy
      ? {
          leaveTypeId: String(policy.leaveType.id),
          employeeId: policy.employee ? String(policy.employee.id) : '',
          entitlementDays: text(policy.entitlementDays),
          accrualCycle: policy.accrualCycle,
          maxBalance: text(policy.maxBalance),
          carryForwardMax: text(policy.carryForwardMax),
          isPaidOverride: policy.isPaidOverride == null ? '' : String(policy.isPaidOverride),
          minServiceDays: text(policy.minServiceDays),
          effectiveFrom: policy.effectiveFrom,
          effectiveTo: policy.effectiveTo ?? '',
          status: policy.status,
        }
      : {
          leaveTypeId: types[0] ? String(types[0].id) : '',
          employeeId: '',
          entitlementDays: '',
          accrualCycle: 'YEARLY',
          maxBalance: '',
          carryForwardMax: '0',
          isPaidOverride: '',
          minServiceDays: '',
          effectiveFrom: `${currentYear()}-01-01`,
          effectiveTo: '',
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
      entitlementDays: num(v.entitlementDays) ?? 0,
      accrualCycle: v.accrualCycle,
      maxBalance: num(v.maxBalance),
      carryForwardMax: num(v.carryForwardMax),
      isPaidOverride: v.employeeId && v.isPaidOverride !== '' ? v.isPaidOverride === 'true' : null,
      minServiceDays: num(v.minServiceDays),
      effectiveFrom: v.effectiveFrom,
      effectiveTo: v.effectiveTo || null,
    };
    try {
      const { message } = policy
        ? await updateLeavePolicy(policy.id, { ...body, status: v.status })
        : await createLeavePolicy({ ...body, leaveTypeId: Number(v.leaveTypeId), employeeId: num(v.employeeId) });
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
      title={policy ? 'Edit leave policy' : 'New leave policy'}
      description="Balances already credited are not changed; the policy applies to credits posted from now on."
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
            label="Leave type"
            value={v.leaveTypeId}
            onChange={set('leaveTypeId')}
            options={types.map((t) => ({ value: String(t.id), label: `${t.name} (${t.code})` }))}
            disabled={Boolean(policy)}
          />
          {policy ? (
            <TextField label="Applies to" value={policy.employee?.displayName ?? 'Everyone in the entity'} disabled />
          ) : (
            <SearchSelect
              label="For one person (optional)"
              value={v.employeeId}
              onChange={(employeeId) => setV((p) => ({ ...p, employeeId }))}
              groups={[
                {
                  options: (people ?? []).map((p) => ({
                    value: String(p.id),
                    label: p.displayName,
                    description: p.employeeCode,
                  })),
                },
              ]}
              placeholder="Everyone in the entity"
              error={errors.employeeId}
            />
          )}
          <TextField
            label="Days a year"
            type="number"
            min={0}
            step={0.5}
            value={v.entitlementDays}
            onChange={set('entitlementDays')}
            error={errors.entitlementDays}
          />
          <SelectField
            label="Credited"
            value={v.accrualCycle}
            onChange={set('accrualCycle')}
            options={ACCRUAL_CYCLES}
          />
          <TextField
            label="Maximum balance (optional)"
            type="number"
            min={0}
            step={0.5}
            value={v.maxBalance}
            onChange={set('maxBalance')}
            error={errors.maxBalance}
          />
          <TextField
            label="Carry into next year (days)"
            type="number"
            min={0}
            step={0.5}
            value={v.carryForwardMax}
            onChange={set('carryForwardMax')}
            error={errors.carryForwardMax}
            hint="0 = nothing; empty = everything."
          />
          <TextField
            label="Minimum service (days, optional)"
            type="number"
            min={0}
            value={v.minServiceDays}
            onChange={set('minServiceDays')}
            error={errors.minServiceDays}
            hint="Leave can be applied for after this many days from joining."
          />
          {v.employeeId && (
            <SelectField
              label="Paid / unpaid for this person"
              value={v.isPaidOverride}
              onChange={set('isPaidOverride')}
              options={[
                { value: '', label: 'As the leave type' },
                { value: 'true', label: 'Paid' },
                { value: 'false', label: 'Unpaid' },
              ]}
              error={errors.isPaidOverride}
            />
          )}
          <TextField
            label="Valid from"
            type="date"
            value={v.effectiveFrom}
            onChange={set('effectiveFrom')}
            error={errors.effectiveFrom}
          />
          <TextField
            label="Valid until (optional)"
            type="date"
            value={v.effectiveTo}
            onChange={set('effectiveTo')}
            error={errors.effectiveTo}
          />
          {policy && <SelectField label="Status" value={v.status} onChange={set('status')} options={STATUSES} />}
        </FormGrid>
      </div>
    </Dialog>
  );
}
