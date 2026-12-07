import { useCallback, useState } from 'react';
import { CalendarCog, Gavel, Landmark, Pencil, Plus, Receipt, Save, Trash2 } from '../../components/ui/symbols.jsx';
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
import { formatDate, formatMoney } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import { EntitySwitcher } from '../hrms/EntitySwitcher.jsx';
import { fetchEntityEmployees } from '../hrms/hrmsApi.js';
import { useActiveEntity } from '../hrms/useActiveEntity.js';
import {
  adjustmentTypesApi,
  listSalaryComponents,
  payrollSettingsApi,
  penaltyRulesApi,
  statutoryRulesApi,
} from './payrollApi.js';
import {
  DIVISOR_METHODS,
  MONTHS,
  PENALTY_METHODS,
  PENALTY_TYPES,
  ROUNDING,
  SLAB_TYPES,
  STATUSES,
  STATUTORY_TYPES,
  divisorLabel,
  penaltyRuleText,
  penaltyTypeLabel,
  statutoryLabel,
} from './payrollLabels.js';

const num = (s) => (s === '' || s == null ? null : Number(s));
const text = (n) => (n == null ? '' : String(n));
const valid = (r) => `${formatDate(r.effectiveFrom)} – ${r.effectiveTo ? formatDate(r.effectiveTo) : 'open'}`;
const StatusBadge = ({ status }) => (
  <Badge tone={status === 'ACTIVE' ? 'success' : 'neutral'}>{status === 'ACTIVE' ? 'Active' : 'Inactive'}</Badge>
);

/** /hrms/payroll/rules — payroll settings, statutory rules, penalty rules and adjustment types (rows 144–147, 149). */
export function PayrollRulesPage() {
  useDocumentTitle('Payroll rules');
  const { hasPermission } = useAuth();
  const { context, entityId, setEntityId, error } = useActiveEntity();
  const canManage = hasPermission('payroll_setup.manage');
  const [version, setVersion] = useState(0);
  const [flash, setFlash] = useState(null);
  const saved = (message) => {
    setFlash(message);
    setVersion((v) => v + 1);
  };
  return (
    <>
      <PageHeader
        eyebrow="HRMS · Payroll"
        title="Payroll rules"
        description="How the entity's payroll month works, statutory deductions, attendance penalties and one-time adjustments. Every rate is entered by you — have statutory rates checked before they are used."
        actions={<EntitySwitcher context={context} entityId={entityId} onChange={setEntityId} />}
      />
      {error && <Alert tone="error">{error.message}</Alert>}
      {flash && (
        <Alert tone="success" className="mb-4">
          {flash}
        </Alert>
      )}
      {entityId && (
        <div className="op-page" key={`${entityId}-${version}`}>
          <Settings entityId={entityId} canManage={canManage} onSaved={saved} />
          <Statutory entityId={entityId} canManage={canManage} onSaved={saved} />
          <Penalties entityId={entityId} canManage={canManage} onSaved={saved} />
          <Adjustments entityId={entityId} canManage={canManage} onSaved={saved} />
        </div>
      )}
    </>
  );
}

/** List panel with an add button and an edit dialog; shared by the four rule kinds. */
function RulePanel({
  api,
  entityId,
  canManage,
  onSaved,
  title,
  description,
  icon,
  addLabel,
  empty,
  head,
  row,
  Editor,
}) {
  const load = useCallback((signal) => api.list(entityId, signal), [api, entityId]);
  const { data: rows, error, loading } = useApiData(load);
  const [editing, setEditing] = useState(null);
  return (
    <Panel
      title={title}
      description={description}
      icon={icon}
      bodyClassName=""
      actions={
        canManage && (
          <Button icon={Plus} onClick={() => setEditing('new')}>
            {addLabel}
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
        <EmptyState icon={icon} title={empty[0]}>
          {empty[1]}
        </EmptyState>
      )}
      {rows && rows.length > 0 && (
        <Table stack>
          <TableHead>
            {head.map((h) => (
              <Th key={h}>{h}</Th>
            ))}
            {canManage && <Th>Edit</Th>}
          </TableHead>
          <TableBody>
            {rows.map((r) => (
              <Tr key={r.id}>
                {row(r)}
                {canManage && (
                  <Td>
                    <Button variant="ghost" icon={Pencil} iconOnly label="Edit" onClick={() => setEditing(r)} />
                  </Td>
                )}
              </Tr>
            ))}
          </TableBody>
        </Table>
      )}
      {editing && (
        <Editor
          api={api}
          entityId={entityId}
          item={editing === 'new' ? null : editing}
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

function useForm(initial) {
  const [v, setV] = useState(initial);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const set = (field) => (e) => setV((p) => ({ ...p, [field]: e.target.value }));
  const flag = (field) => (checked) => setV((p) => ({ ...p, [field]: checked }));
  const submit = async (call, onSaved) => {
    setSaving(true);
    setErrors({});
    setFormError(null);
    try {
      const { message } = await call();
      onSaved(message);
    } catch (err) {
      setErrors(err.fieldErrors ?? {});
      setFormError(err.message);
      setSaving(false);
    }
  };
  return { v, setV, set, flag, errors, formError, saving, submit };
}

function EditDialog({ title, description, f, onClose, onSave, children }) {
  return (
    <Dialog
      open
      onClose={onClose}
      title={title}
      description={description}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button icon={Save} onClick={onSave} loading={f.saving}>
            Save
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {f.formError && <Alert tone="error">{f.formError}</Alert>}
        {children}
      </div>
    </Dialog>
  );
}

function DateFields({ f }) {
  return (
    <>
      <TextField
        label="Valid from"
        type="date"
        value={f.v.effectiveFrom}
        onChange={f.set('effectiveFrom')}
        error={f.errors.effectiveFrom}
      />
      <TextField
        label="Valid until (optional)"
        type="date"
        value={f.v.effectiveTo}
        onChange={f.set('effectiveTo')}
        error={f.errors.effectiveTo}
      />
    </>
  );
}

const yearStart = () => `${new Date().getFullYear()}-01-01`;

/* ---------------- Payroll settings ---------------- */

function Settings(props) {
  return (
    <RulePanel
      {...props}
      api={payrollSettingsApi}
      title="Payroll month"
      description="The payroll period, attendance cut-off, payment day, how the daily rate is worked out and rounding."
      icon={CalendarCog}
      addLabel="New setting"
      empty={[
        'No payroll setting yet',
        'Add one before the first payroll run, e.g. calendar month, days in the month.',
      ]}
      head={['Period', 'Daily rate', 'Cut-off / payment', 'Rounding', 'Valid']}
      row={(s) => (
        <>
          <Td className="text-ink">
            {s.periodStartDay === 1 ? 'Calendar month' : `${s.periodStartDay}th to the ${s.periodStartDay - 1}th`}
          </Td>
          <Td className="text-ink-muted">
            {s.divisorMethod === 'FIXED_DAYS'
              ? `Monthly ÷ ${s.fixedDivisor} days`
              : `Monthly ÷ ${divisorLabel(s.divisorMethod).toLowerCase()}`}
          </Td>
          <Td className="text-ink-muted">
            {s.attendanceCutoffDay ? `Cut-off day ${s.attendanceCutoffDay}` : 'No cut-off'} ·{' '}
            {s.paymentDay ? `paid on day ${s.paymentDay}` : 'no payment day'}
          </Td>
          <Td className="text-ink-muted">{ROUNDING.find((r) => r.value === s.rounding)?.label}</Td>
          <Td className="whitespace-nowrap text-ink-muted">{valid(s)}</Td>
        </>
      )}
      Editor={SettingDialog}
    />
  );
}

function SettingDialog({ api, entityId, item, onClose, onSaved }) {
  const f = useForm(
    item
      ? {
          ...item,
          periodStartDay: text(item.periodStartDay),
          attendanceCutoffDay: text(item.attendanceCutoffDay),
          paymentDay: text(item.paymentDay),
          fixedDivisor: text(item.fixedDivisor),
          effectiveTo: item.effectiveTo ?? '',
        }
      : {
          periodStartDay: '1',
          attendanceCutoffDay: '',
          paymentDay: '',
          divisorMethod: 'CALENDAR_DAYS',
          fixedDivisor: '',
          rounding: 'NONE',
          effectiveFrom: yearStart(),
          effectiveTo: '',
        },
  );
  const save = () => {
    const body = {
      periodStartDay: num(f.v.periodStartDay) ?? 1,
      attendanceCutoffDay: num(f.v.attendanceCutoffDay),
      paymentDay: num(f.v.paymentDay),
      divisorMethod: f.v.divisorMethod,
      fixedDivisor: f.v.divisorMethod === 'FIXED_DAYS' ? num(f.v.fixedDivisor) : null,
      rounding: f.v.rounding,
      effectiveFrom: f.v.effectiveFrom,
      effectiveTo: f.v.effectiveTo || null,
    };
    f.submit(() => (item ? api.update(item.id, body) : api.create({ ...body, entityId: Number(entityId) })), onSaved);
  };
  return (
    <EditDialog title={item ? 'Edit payroll setting' : 'New payroll setting'} f={f} onClose={onClose} onSave={save}>
      <FormGrid>
        <TextField
          label="Period starts on day"
          type="number"
          min={1}
          max={28}
          value={f.v.periodStartDay}
          onChange={f.set('periodStartDay')}
          error={f.errors.periodStartDay}
          hint="1 = calendar month."
        />
        <TextField
          label="Attendance cut-off day (optional)"
          type="number"
          min={1}
          max={31}
          value={f.v.attendanceCutoffDay}
          onChange={f.set('attendanceCutoffDay')}
          error={f.errors.attendanceCutoffDay}
        />
        <TextField
          label="Payment day (optional)"
          type="number"
          min={1}
          max={31}
          value={f.v.paymentDay}
          onChange={f.set('paymentDay')}
          error={f.errors.paymentDay}
        />
        <SelectField
          label="Daily rate = monthly salary ÷"
          value={f.v.divisorMethod}
          onChange={f.set('divisorMethod')}
          options={DIVISOR_METHODS}
        />
        {f.v.divisorMethod === 'FIXED_DAYS' && (
          <TextField
            label="Number of days"
            type="number"
            min={1}
            max={31}
            value={f.v.fixedDivisor}
            onChange={f.set('fixedDivisor')}
            error={f.errors.fixedDivisor}
            hint="e.g. 30"
          />
        )}
        <SelectField label="Rounding" value={f.v.rounding} onChange={f.set('rounding')} options={ROUNDING} />
        <DateFields f={f} />
      </FormGrid>
    </EditDialog>
  );
}

/* ---------------- Statutory rules ---------------- */

function Statutory(props) {
  return (
    <RulePanel
      {...props}
      api={statutoryRulesApi}
      title="Statutory deductions"
      description="PF, ESIC, Professional tax, LWF and others. Enter the rates that apply to this entity after checking them."
      icon={Landmark}
      addLabel="New rule"
      empty={['No statutory rules', 'Nothing is pre-filled. Add the rules that apply to this entity.']}
      head={['Rule', 'How', 'Deducted as', 'Valid', 'Status']}
      row={(r) => (
        <>
          <Td>
            <span className="font-medium text-ink">{r.name}</span>
            <span className="block text-caption text-ink-muted">{statutoryLabel(r.ruleType)}</span>
          </Td>
          <Td className="text-ink-muted">
            {SLAB_TYPES.includes(r.ruleType) ? (
              `${r.slabs.length} slab${r.slabs.length === 1 ? '' : 's'}`
            ) : (
              <>
                Employee {r.employeeRate ?? 0}% · employer {r.employerRate ?? 0}%
                {r.baseCeiling != null && (
                  <span className="block text-caption">base at most {formatMoney(r.baseCeiling)}</span>
                )}
              </>
            )}
            {r.eligibilityMaxGross != null && (
              <span className="block text-caption">only when gross ≤ {formatMoney(r.eligibilityMaxGross)}</span>
            )}
          </Td>
          <Td>
            <CodeChip>{r.deductionComponent.code}</CodeChip>
            {r.employerComponent && (
              <>
                {' '}
                <CodeChip>{r.employerComponent.code}</CodeChip>
              </>
            )}
          </Td>
          <Td className="whitespace-nowrap text-ink-muted">{valid(r)}</Td>
          <Td>
            <StatusBadge status={r.status} />
          </Td>
        </>
      )}
      Editor={StatutoryDialog}
    />
  );
}

function StatutoryDialog({ api, entityId, item, onClose, onSaved }) {
  const loadComponents = useCallback((signal) => listSalaryComponents(entityId, signal), [entityId]);
  const { data: components } = useApiData(loadComponents);
  const of = (kind) => (components ?? []).filter((c) => c.kind === kind && c.status === 'ACTIVE');
  const options = (kind) => of(kind).map((c) => ({ value: String(c.id), label: `${c.code} · ${c.name}` }));
  const f = useForm(
    item
      ? {
          ruleType: item.ruleType,
          name: item.name,
          employeeRate: text(item.employeeRate),
          employerRate: text(item.employerRate),
          baseComponentIds: item.baseComponentIds.map(String),
          baseCeiling: text(item.baseCeiling),
          eligibilityMaxGross: text(item.eligibilityMaxGross),
          deductionComponentId: String(item.deductionComponent.id),
          employerComponentId: item.employerComponent ? String(item.employerComponent.id) : '',
          slabs: item.slabs.map((s) => ({
            fromAmount: text(s.fromAmount),
            toAmount: text(s.toAmount),
            amount: text(s.amount),
            month: text(s.month),
          })),
          effectiveFrom: item.effectiveFrom,
          effectiveTo: item.effectiveTo ?? '',
          status: item.status,
        }
      : {
          ruleType: 'PF',
          name: '',
          employeeRate: '',
          employerRate: '',
          baseComponentIds: [],
          baseCeiling: '',
          eligibilityMaxGross: '',
          deductionComponentId: '',
          employerComponentId: '',
          slabs: [{ fromAmount: '0', toAmount: '', amount: '', month: '' }],
          effectiveFrom: yearStart(),
          effectiveTo: '',
          status: 'ACTIVE',
        },
  );
  const slabType = SLAB_TYPES.includes(f.v.ruleType);
  const setSlab = (i, field) => (e) =>
    f.setV((p) => ({ ...p, slabs: p.slabs.map((s, j) => (j === i ? { ...s, [field]: e.target.value } : s)) }));
  const toggleBase = (id) => (checked) =>
    f.setV((p) => ({
      ...p,
      baseComponentIds: checked ? [...p.baseComponentIds, id] : p.baseComponentIds.filter((x) => x !== id),
    }));
  const deduction = f.v.deductionComponentId || options('DEDUCTION')[0]?.value || '';

  const save = () => {
    const body = {
      name: f.v.name,
      deductionComponentId: num(deduction),
      eligibilityMaxGross: num(f.v.eligibilityMaxGross),
      effectiveFrom: f.v.effectiveFrom,
      effectiveTo: f.v.effectiveTo || null,
      ...(slabType
        ? {
            slabs: f.v.slabs.map((s) => ({
              fromAmount: num(s.fromAmount) ?? 0,
              toAmount: num(s.toAmount),
              amount: num(s.amount) ?? 0,
              month: num(s.month),
            })),
          }
        : {
            employeeRate: num(f.v.employeeRate),
            employerRate: num(f.v.employerRate),
            baseComponentIds: f.v.baseComponentIds.map(Number),
            baseCeiling: num(f.v.baseCeiling),
            employerComponentId: num(f.v.employerComponentId),
          }),
    };
    f.submit(
      () =>
        item
          ? api.update(item.id, { ...body, status: f.v.status })
          : api.create({ ...body, ruleType: f.v.ruleType, entityId: Number(entityId) }),
      onSaved,
    );
  };

  return (
    <EditDialog
      title={item ? `Edit ${item.name}` : 'New statutory rule'}
      description="Rates are percent of the earned base. Check every rate and limit against the current law before using it."
      f={f}
      onClose={onClose}
      onSave={save}
    >
      {components && of('DEDUCTION').length === 0 && (
        <Alert tone="warning">Create a deduction component first (Salary setup), e.g. PF_EE or PT.</Alert>
      )}
      <FormGrid>
        <SelectField
          label="Type"
          value={f.v.ruleType}
          onChange={f.set('ruleType')}
          options={STATUTORY_TYPES}
          disabled={Boolean(item)}
        />
        <TextField label="Name" value={f.v.name} onChange={f.set('name')} error={f.errors.name} maxLength={100} />
        <SelectField
          label="Deducted as"
          value={deduction}
          onChange={f.set('deductionComponentId')}
          options={options('DEDUCTION')}
          error={f.errors.deductionComponentId}
        />
        <TextField
          label="Only when monthly gross is at most (optional)"
          type="number"
          min={0}
          step="0.01"
          value={f.v.eligibilityMaxGross}
          onChange={f.set('eligibilityMaxGross')}
          error={f.errors.eligibilityMaxGross}
        />
        {!slabType && (
          <>
            <TextField
              label="Employee rate (%)"
              type="number"
              min={0}
              max={100}
              step="0.0001"
              value={f.v.employeeRate}
              onChange={f.set('employeeRate')}
              error={f.errors.employeeRate}
            />
            <TextField
              label="Employer rate (%)"
              type="number"
              min={0}
              max={100}
              step="0.0001"
              value={f.v.employerRate}
              onChange={f.set('employerRate')}
              error={f.errors.employerRate}
            />
            <SelectField
              label="Employer share as"
              value={f.v.employerComponentId}
              onChange={f.set('employerComponentId')}
              options={[{ value: '', label: 'No employer share' }, ...options('EMPLOYER_CONTRIBUTION')]}
              error={f.errors.employerComponentId}
            />
            <TextField
              label="Base at most (optional)"
              type="number"
              min={0}
              step="0.01"
              value={f.v.baseCeiling}
              onChange={f.set('baseCeiling')}
              error={f.errors.baseCeiling}
              hint="The rate applies to the base up to this amount."
            />
          </>
        )}
        <DateFields f={f} />
        {item && <SelectField label="Status" value={f.v.status} onChange={f.set('status')} options={STATUSES} />}
      </FormGrid>

      {!slabType && (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-small font-semibold text-ink">Base: the earned amounts of</legend>
          {of('EARNING').map((c) => (
            <Checkbox
              key={c.id}
              label={`${c.code} · ${c.name}`}
              checked={f.v.baseComponentIds.includes(String(c.id))}
              onChange={toggleBase(String(c.id))}
            />
          ))}
          {f.errors.baseComponentIds && <p className="text-small text-danger-text">{f.errors.baseComponentIds}</p>}
        </fieldset>
      )}

      {slabType && (
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-1 text-small font-semibold text-ink">Amount by monthly gross</legend>
          {f.v.slabs.map((s, i) => (
            <div key={i} className="rounded-xl border border-glass-line bg-surface-alt/40 p-3">
              <FormGrid>
                <TextField
                  label="Gross from"
                  type="number"
                  min={0}
                  step="0.01"
                  value={s.fromAmount}
                  onChange={setSlab(i, 'fromAmount')}
                  error={f.errors[`slabs.${i}.fromAmount`]}
                />
                <TextField
                  label="Gross up to (empty = no limit)"
                  type="number"
                  min={0}
                  step="0.01"
                  value={s.toAmount}
                  onChange={setSlab(i, 'toAmount')}
                  error={f.errors[`slabs.${i}.toAmount`]}
                />
                <TextField
                  label="Amount"
                  type="number"
                  min={0}
                  step="0.01"
                  value={s.amount}
                  onChange={setSlab(i, 'amount')}
                  error={f.errors[`slabs.${i}.amount`]}
                />
                <SelectField
                  label="Month"
                  value={s.month}
                  onChange={setSlab(i, 'month')}
                  options={[{ value: '', label: 'Every month' }, ...MONTHS]}
                />
              </FormGrid>
              {f.v.slabs.length > 1 && (
                <div className="mt-2 flex justify-end">
                  <Button
                    variant="ghost"
                    icon={Trash2}
                    onClick={() => f.setV((p) => ({ ...p, slabs: p.slabs.filter((_, j) => j !== i) }))}
                  >
                    Remove
                  </Button>
                </div>
              )}
            </div>
          ))}
          {f.errors.slabs && <p className="text-small text-danger-text">{f.errors.slabs}</p>}
          <div>
            <Button
              variant="secondary"
              icon={Plus}
              onClick={() =>
                f.setV((p) => ({ ...p, slabs: [...p.slabs, { fromAmount: '', toAmount: '', amount: '', month: '' }] }))
              }
            >
              Add slab
            </Button>
          </div>
        </fieldset>
      )}
    </EditDialog>
  );
}

/* ---------------- Penalty rules ---------------- */

function Penalties(props) {
  return (
    <RulePanel
      {...props}
      api={penaltyRulesApi}
      title="Attendance penalties"
      description="Money deducted for late arrival, early departure and short hours, from the minutes attendance already worked out. A rule for one person wins over the entity rule."
      icon={Gavel}
      addLabel="New penalty rule"
      empty={['No penalty rules', 'Without a rule, late and early minutes cost nothing.']}
      head={['For', 'Applies to', 'Deduction', 'Valid', 'Status']}
      row={(r) => (
        <>
          <Td className="text-ink">{penaltyTypeLabel(r.penaltyType)}</Td>
          <Td className="text-ink-muted">{r.employee ? r.employee.displayName : 'Everyone in the entity'}</Td>
          <Td className="text-ink-muted">{penaltyRuleText(r)}</Td>
          <Td className="whitespace-nowrap text-ink-muted">{valid(r)}</Td>
          <Td>
            <StatusBadge status={r.status} />
          </Td>
        </>
      )}
      Editor={PenaltyDialog}
    />
  );
}

function PenaltyDialog({ api, entityId, item, onClose, onSaved }) {
  const loadPeople = useCallback((signal) => fetchEntityEmployees(entityId, signal), [entityId]);
  const { data: people } = useApiData(loadPeople);
  const f = useForm(
    item
      ? {
          penaltyType: item.penaltyType,
          employeeId: item.employee ? String(item.employee.id) : '',
          method: item.method,
          value: text(item.value),
          freeOccurrences: text(item.freeOccurrences),
          afterN: text(item.afterN),
          effectiveFrom: item.effectiveFrom,
          effectiveTo: item.effectiveTo ?? '',
          status: item.status,
        }
      : {
          penaltyType: 'LATE',
          employeeId: '',
          method: 'PER_MINUTE',
          value: '',
          freeOccurrences: '',
          afterN: '',
          effectiveFrom: yearStart(),
          effectiveTo: '',
          status: 'ACTIVE',
        },
  );
  const afterN = f.v.method.endsWith('_AFTER_N');
  const save = () => {
    const body = {
      method: f.v.method,
      value: num(f.v.value),
      freeOccurrences: num(f.v.freeOccurrences),
      afterN: num(f.v.afterN),
      effectiveFrom: f.v.effectiveFrom,
      effectiveTo: f.v.effectiveTo || null,
    };
    f.submit(
      () =>
        item
          ? api.update(item.id, { ...body, status: f.v.status })
          : api.create({
              ...body,
              entityId: Number(entityId),
              penaltyType: f.v.penaltyType,
              employeeId: num(f.v.employeeId),
            }),
      onSaved,
    );
  };
  return (
    <EditDialog
      title={item ? 'Edit penalty rule' : 'New penalty rule'}
      description="Deductions must stay within what wage law allows for this entity."
      f={f}
      onClose={onClose}
      onSave={save}
    >
      <FormGrid>
        <SelectField
          label="For"
          value={f.v.penaltyType}
          onChange={f.set('penaltyType')}
          options={PENALTY_TYPES}
          disabled={Boolean(item)}
        />
        {item ? (
          <TextField label="Applies to" value={item.employee?.displayName ?? 'Everyone in the entity'} disabled />
        ) : (
          <SearchSelect
            label="For one person (optional)"
            value={f.v.employeeId}
            onChange={(employeeId) => f.setV((p) => ({ ...p, employeeId }))}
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
            error={f.errors.employeeId}
          />
        )}
        <SelectField label="Deduction" value={f.v.method} onChange={f.set('method')} options={PENALTY_METHODS} />
        {['PER_MINUTE', 'FIXED_PER_DAY'].includes(f.v.method) && (
          <TextField
            label={f.v.method === 'PER_MINUTE' ? 'Amount per minute (optional)' : 'Amount per day'}
            type="number"
            min={0}
            step="0.01"
            value={f.v.value}
            onChange={f.set('value')}
            error={f.errors.value}
            hint={f.v.method === 'PER_MINUTE' ? "Empty = the person's own pay per minute." : undefined}
          />
        )}
        {afterN && (
          <TextField
            label="Every how many times (N)"
            type="number"
            min={1}
            max={31}
            value={f.v.afterN}
            onChange={f.set('afterN')}
            error={f.errors.afterN}
            hint="e.g. 3 = half a day for every 3 late arrivals."
          />
        )}
        {f.v.method !== 'NONE' && (
          <TextField
            label="Free times each month (optional)"
            type="number"
            min={0}
            max={31}
            value={f.v.freeOccurrences}
            onChange={f.set('freeOccurrences')}
            error={f.errors.freeOccurrences}
          />
        )}
        <DateFields f={f} />
        {item && <SelectField label="Status" value={f.v.status} onChange={f.set('status')} options={STATUSES} />}
      </FormGrid>
    </EditDialog>
  );
}

/* ---------------- Adjustment types ---------------- */

function Adjustments(props) {
  return (
    <RulePanel
      {...props}
      api={adjustmentTypesApi}
      title="Adjustment types"
      description="One-time earnings and deductions entered in a payroll month, e.g. Bonus, Arrears, Recovery — and TDS, entered per person each month."
      icon={Receipt}
      addLabel="New adjustment type"
      empty={['No adjustment types', 'Add e.g. TDS (deduction, linked to a TDS component), Bonus or Recovery.']}
      head={['Type', 'Earning / deduction', 'Shown as', 'Reason', 'Status']}
      row={(t) => (
        <>
          <Td>
            <span className="font-medium text-ink">{t.name}</span> <CodeChip>{t.code}</CodeChip>
          </Td>
          <Td className="text-ink-muted">{t.kind === 'EARNING' ? 'Earning' : 'Deduction'}</Td>
          <Td>
            {t.component ? <CodeChip>{t.component.code}</CodeChip> : <span className="text-ink-muted">Itself</span>}
          </Td>
          <Td className="text-ink-muted">{t.reasonRequired ? 'Required' : 'Optional'}</Td>
          <Td>
            <StatusBadge status={t.status} />
          </Td>
        </>
      )}
      Editor={AdjustmentDialog}
    />
  );
}

function AdjustmentDialog({ api, entityId, item, onClose, onSaved }) {
  const loadComponents = useCallback((signal) => listSalaryComponents(entityId, signal), [entityId]);
  const { data: components } = useApiData(loadComponents);
  const f = useForm(
    item
      ? {
          code: item.code,
          name: item.name,
          kind: item.kind,
          componentId: item.component ? String(item.component.id) : '',
          reasonRequired: item.reasonRequired,
          status: item.status,
        }
      : { code: '', name: '', kind: 'DEDUCTION', componentId: '', reasonRequired: true, status: 'ACTIVE' },
  );
  const matching = (components ?? []).filter((c) => c.kind === f.v.kind && c.status === 'ACTIVE');
  const save = () => {
    const body = {
      code: f.v.code,
      name: f.v.name,
      kind: f.v.kind,
      componentId: num(f.v.componentId),
      reasonRequired: f.v.reasonRequired,
    };
    f.submit(
      () =>
        item
          ? api.update(item.id, { ...body, status: f.v.status })
          : api.create({ ...body, entityId: Number(entityId) }),
      onSaved,
    );
  };
  return (
    <EditDialog title={item ? `Edit ${item.name}` : 'New adjustment type'} f={f} onClose={onClose} onSave={save}>
      <FormGrid>
        <TextField label="Name" value={f.v.name} onChange={f.set('name')} error={f.errors.name} maxLength={100} />
        <TextField label="Code" value={f.v.code} onChange={f.set('code')} error={f.errors.code} maxLength={20} />
        <SelectField
          label="Earning or deduction"
          value={f.v.kind}
          onChange={(e) => f.setV((p) => ({ ...p, kind: e.target.value, componentId: '' }))}
          options={[
            { value: 'DEDUCTION', label: 'Deduction' },
            { value: 'EARNING', label: 'Earning' },
          ]}
        />
        <SelectField
          label="Shown on the payslip as (optional)"
          value={f.v.componentId}
          onChange={f.set('componentId')}
          options={[
            { value: '', label: 'Its own line' },
            ...matching.map((c) => ({ value: String(c.id), label: `${c.code} · ${c.name}` })),
          ]}
          error={f.errors.componentId}
        />
        {item && <SelectField label="Status" value={f.v.status} onChange={f.set('status')} options={STATUSES} />}
      </FormGrid>
      <Checkbox
        label="A reason is required for each entry"
        checked={f.v.reasonRequired}
        onChange={f.flag('reasonRequired')}
      />
    </EditDialog>
  );
}
