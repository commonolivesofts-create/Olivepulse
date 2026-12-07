import { useCallback, useState } from 'react';
import { Calculator, Layers, Pencil, Plus, Save, Trash2, Wallet } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Checkbox } from '../../components/ui/Checkbox.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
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
import { formatDate, formatMoney } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import { EntitySwitcher } from '../hrms/EntitySwitcher.jsx';
import { useActiveEntity } from '../hrms/useActiveEntity.js';
import {
  createSalaryComponent,
  createSalaryStructure,
  listSalaryComponents,
  listSalaryStructures,
  previewSalaryStructure,
  updateSalaryComponent,
  updateSalaryStructure,
} from './payrollApi.js';
import { CALC_METHODS, COMPONENT_KINDS, NATURES, STATUSES, kindLabel, lineRule } from './payrollLabels.js';

const num = (s) => (s === '' || s == null ? null : Number(s));
const text = (n) => (n == null ? '' : String(n));

/** /hrms/payroll/setup — salary components and salary structures of the entity (spreadsheet rows 140, 141). */
export function PayrollSetupPage() {
  useDocumentTitle('Salary setup');
  const { hasPermission } = useAuth();
  const { context, entityId, setEntityId, error } = useActiveEntity();
  const canManage = hasPermission('payroll_setup.manage');
  const [version, setVersion] = useState(0);
  const [flash, setFlash] = useState(null);
  const saved = (message) => {
    setFlash({ tone: 'success', message });
    setVersion((v) => v + 1);
  };

  return (
    <>
      <PageHeader
        eyebrow="HRMS · Payroll"
        title="Salary setup"
        description="The earnings, deductions and employer contributions of the entity, and the salary structures that combine them. No rates are built in: everything here is entered by you."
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
          <Components entityId={entityId} canManage={canManage} onSaved={saved} />
          <Structures entityId={entityId} canManage={canManage} onSaved={saved} />
        </div>
      )}
    </>
  );
}

/* ---------------- Components ---------------- */

function Components({ entityId, canManage, onSaved }) {
  const load = useCallback((signal) => listSalaryComponents(entityId, signal), [entityId]);
  const { data: rows, error, loading } = useApiData(load);
  const [editing, setEditing] = useState(null);
  return (
    <Panel
      title="Salary components"
      icon={Wallet}
      bodyClassName=""
      actions={
        canManage && (
          <Button icon={Plus} onClick={() => setEditing('new')}>
            New component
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
        <EmptyState icon={Wallet} title="No salary components yet">
          Create the parts of a salary, e.g. Basic (BASIC), House rent allowance (HRA), Special allowance (SPECIAL), and
          deductions such as TDS.
        </EmptyState>
      )}
      {rows && rows.length > 0 && (
        <Table stack>
          <TableHead>
            <Th>Component</Th>
            <Th>Type</Th>
            <Th>Nature</Th>
            <Th>Taxable</Th>
            <Th>Loss of pay</Th>
            <Th>Status</Th>
            {canManage && <Th>Edit</Th>}
          </TableHead>
          <TableBody>
            {rows.map((c) => (
              <Tr key={c.id}>
                <Td>
                  <span className="font-medium text-ink">{c.name}</span> <CodeChip>{c.code}</CodeChip>
                </Td>
                <Td className="text-ink-muted">{kindLabel(c.kind)}</Td>
                <Td className="text-ink-muted">{c.nature === 'FIXED' ? 'Fixed' : 'Variable'}</Td>
                <Td className="text-ink-muted">{c.isTaxable ? 'Yes' : 'No'}</Td>
                <Td className="text-ink-muted">{c.affectedByLop ? 'Reduced' : 'Not reduced'}</Td>
                <Td>
                  <Badge tone={c.status === 'ACTIVE' ? 'success' : 'neutral'}>
                    {c.status === 'ACTIVE' ? 'Active' : 'Inactive'}
                  </Badge>
                </Td>
                {canManage && (
                  <Td>
                    <Button
                      variant="ghost"
                      icon={Pencil}
                      iconOnly
                      label={`Edit ${c.name}`}
                      onClick={() => setEditing(c)}
                    />
                  </Td>
                )}
              </Tr>
            ))}
          </TableBody>
        </Table>
      )}
      {editing && (
        <ComponentDialog
          entityId={entityId}
          component={editing === 'new' ? null : editing}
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

function ComponentDialog({ entityId, component, onClose, onSaved }) {
  const [v, setV] = useState(
    component
      ? { ...component, displayOrder: text(component.displayOrder) }
      : {
          code: '',
          name: '',
          kind: 'EARNING',
          nature: 'FIXED',
          isTaxable: true,
          affectedByLop: true,
          displayOrder: '0',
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
      kind: v.kind,
      nature: v.nature,
      isTaxable: v.isTaxable,
      affectedByLop: v.affectedByLop,
      displayOrder: num(v.displayOrder) ?? 0,
    };
    try {
      const { message } = component
        ? await updateSalaryComponent(component.id, { ...body, status: v.status })
        : await createSalaryComponent({ ...body, entityId: Number(entityId) });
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
      title={component ? `Edit ${component.name}` : 'New salary component'}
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
            hint="Used in formulas, e.g. BASIC. Letters, digits and underscore."
          />
          <SelectField
            label="Type"
            value={v.kind}
            onChange={set('kind')}
            options={COMPONENT_KINDS}
            error={errors.kind}
          />
          <SelectField label="Nature" value={v.nature} onChange={set('nature')} options={NATURES} />
          <TextField
            label="Order on the payslip"
            type="number"
            min={0}
            value={v.displayOrder}
            onChange={set('displayOrder')}
            error={errors.displayOrder}
          />
          {component && <SelectField label="Status" value={v.status} onChange={set('status')} options={STATUSES} />}
        </FormGrid>
        <Checkbox label="Taxable" checked={v.isTaxable} onChange={flag('isTaxable')} />
        <Checkbox
          label="Reduced for absent days and unpaid leave (loss of pay)"
          checked={v.affectedByLop}
          onChange={flag('affectedByLop')}
        />
      </div>
    </Dialog>
  );
}

/* ---------------- Structures ---------------- */

function Structures({ entityId, canManage, onSaved }) {
  const loadStructures = useCallback((signal) => listSalaryStructures(entityId, signal), [entityId]);
  const loadComponents = useCallback((signal) => listSalaryComponents(entityId, signal), [entityId]);
  const { data: rows, error, loading } = useApiData(loadStructures);
  const { data: components } = useApiData(loadComponents);
  const [editing, setEditing] = useState(null);
  const [trying, setTrying] = useState(null);
  return (
    <Panel
      title="Salary structures"
      description="A structure says how a monthly gross is split into components. Assign it to people under Employee salaries."
      icon={Layers}
      bodyClassName=""
      actions={
        canManage &&
        components?.length > 0 && (
          <Button icon={Plus} onClick={() => setEditing('new')}>
            New structure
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
        <EmptyState icon={Layers} title="No salary structures yet">
          {components?.length
            ? 'Create a structure, e.g. Basic 40% of the gross, HRA 50% of Basic and Special allowance as the balance.'
            : 'Create the salary components first.'}
        </EmptyState>
      )}
      {rows && rows.length > 0 && (
        <Table stack>
          <TableHead>
            <Th>Structure</Th>
            <Th>Components</Th>
            <Th>Valid</Th>
            <Th>Status</Th>
            <Th>Actions</Th>
          </TableHead>
          <TableBody>
            {rows.map((s) => (
              <Tr key={s.id}>
                <Td>
                  <span className="font-medium text-ink">{s.name}</span> <CodeChip>{s.code}</CodeChip>
                  {s.applicableCategory && (
                    <span className="block text-caption text-ink-muted">{s.applicableCategory}</span>
                  )}
                </Td>
                <Td className="text-ink-muted">
                  <ul className="flex flex-col gap-0.5">
                    {s.lines.map((l) => (
                      <li key={l.id}>
                        <span className="font-mono text-ink">{l.code}</span> · {lineRule(l)}
                      </li>
                    ))}
                  </ul>
                </Td>
                <Td className="whitespace-nowrap text-ink-muted">
                  {formatDate(s.effectiveFrom)} – {s.effectiveTo ? formatDate(s.effectiveTo) : 'open'}
                </Td>
                <Td>
                  <Badge tone={s.status === 'ACTIVE' ? 'success' : 'neutral'}>
                    {s.status === 'ACTIVE' ? 'Active' : 'Inactive'}
                  </Badge>
                </Td>
                <Td>
                  <div className="flex gap-1">
                    <Button
                      variant="ghost"
                      icon={Calculator}
                      iconOnly
                      label={`Try ${s.name} with an amount`}
                      onClick={() => setTrying(s)}
                    />
                    {canManage && (
                      <Button
                        variant="ghost"
                        icon={Pencil}
                        iconOnly
                        label={`Edit ${s.name}`}
                        onClick={() => setEditing(s)}
                      />
                    )}
                  </div>
                </Td>
              </Tr>
            ))}
          </TableBody>
        </Table>
      )}
      {editing && (
        <StructureDialog
          entityId={entityId}
          components={(components ?? []).filter((c) => c.status === 'ACTIVE')}
          structure={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(message) => {
            setEditing(null);
            onSaved(message);
          }}
        />
      )}
      {trying && <PreviewDialog structure={trying} onClose={() => setTrying(null)} />}
    </Panel>
  );
}

const emptyLine = (componentId = '') => ({
  componentId,
  calcMethod: 'FIXED',
  amount: '',
  percent: '',
  percentOfComponentId: '',
  formula: '',
});

function StructureDialog({ entityId, components, structure, onClose, onSaved }) {
  const [v, setV] = useState(
    structure
      ? {
          code: structure.code,
          name: structure.name,
          applicableCategory: structure.applicableCategory ?? '',
          effectiveFrom: structure.effectiveFrom,
          effectiveTo: structure.effectiveTo ?? '',
          status: structure.status,
        }
      : {
          code: '',
          name: '',
          applicableCategory: '',
          effectiveFrom: `${new Date().getFullYear()}-01-01`,
          effectiveTo: '',
          status: 'ACTIVE',
        },
  );
  const [lines, setLines] = useState(
    structure
      ? structure.lines.map((l) => ({
          componentId: String(l.componentId),
          calcMethod: l.calcMethod,
          amount: text(l.amount),
          percent: text(l.percent),
          percentOfComponentId: l.percentOfComponentId ? String(l.percentOfComponentId) : '',
          formula: l.formula ?? '',
        }))
      : [emptyLine(components[0] ? String(components[0].id) : '')],
  );
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const set = (field) => (e) => setV((p) => ({ ...p, [field]: e.target.value }));
  const setLine = (i, field) => (e) =>
    setLines((all) => all.map((l, j) => (j === i ? { ...l, [field]: e.target.value } : l)));
  const componentOptions = components.map((c) => ({ value: String(c.id), label: `${c.code} · ${c.name}` }));

  const save = async () => {
    setSaving(true);
    setErrors({});
    setFormError(null);
    const body = {
      code: v.code,
      name: v.name,
      applicableCategory: v.applicableCategory,
      effectiveFrom: v.effectiveFrom,
      effectiveTo: v.effectiveTo || null,
      lines: lines.map((l) => ({
        componentId: Number(l.componentId),
        calcMethod: l.calcMethod,
        ...(l.calcMethod === 'FIXED' ? { amount: num(l.amount) } : {}),
        ...(l.calcMethod === 'PERCENT'
          ? { percent: num(l.percent), percentOfComponentId: num(l.percentOfComponentId) }
          : {}),
        ...(l.calcMethod === 'FORMULA' ? { formula: l.formula } : {}),
      })),
    };
    try {
      const { message } = structure
        ? await updateSalaryStructure(structure.id, { ...body, status: v.status })
        : await createSalaryStructure({ ...body, entityId: Number(entityId) });
      onSaved(message);
    } catch (err) {
      setErrors(err.fieldErrors ?? {});
      setFormError(err.fieldErrors?.lines ?? err.message);
      setSaving(false);
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={structure ? `Edit ${structure.name}` : 'New salary structure'}
      description="Formulas may use component codes, GROSS (the monthly gross), + − × ÷, brackets, MIN, MAX and ROUND, e.g. ROUND(MIN(BASIC, 15000) * 0.12)."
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
      <div className="flex flex-col gap-4">
        {formError && <Alert tone="error">{formError}</Alert>}
        <FormGrid>
          <TextField label="Name" value={v.name} onChange={set('name')} error={errors.name} maxLength={100} />
          <TextField label="Code" value={v.code} onChange={set('code')} error={errors.code} maxLength={20} />
          <TextField
            label="For (optional)"
            value={v.applicableCategory}
            onChange={set('applicableCategory')}
            error={errors.applicableCategory}
            maxLength={100}
            hint="e.g. Teaching staff, Grade B"
          />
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
          {structure && <SelectField label="Status" value={v.status} onChange={set('status')} options={STATUSES} />}
        </FormGrid>

        <fieldset className="flex flex-col gap-3">
          <legend className="mb-2 text-small font-semibold text-ink">Components and how they are calculated</legend>
          {lines.map((line, i) => (
            <div key={i} className="rounded-xl border border-glass-line bg-surface-alt/40 p-3">
              <FormGrid>
                <SelectField
                  label={`Component ${i + 1}`}
                  value={line.componentId}
                  onChange={setLine(i, 'componentId')}
                  options={componentOptions}
                  error={errors[`lines.${i}.componentId`]}
                />
                <SelectField
                  label="Calculated as"
                  value={line.calcMethod}
                  onChange={setLine(i, 'calcMethod')}
                  options={CALC_METHODS}
                />
                {line.calcMethod === 'FIXED' && (
                  <TextField
                    label="Amount per month"
                    type="number"
                    min={0}
                    step="0.01"
                    value={line.amount}
                    onChange={setLine(i, 'amount')}
                    error={errors[`lines.${i}.amount`]}
                  />
                )}
                {line.calcMethod === 'PERCENT' && (
                  <>
                    <TextField
                      label="Percent"
                      type="number"
                      min={0}
                      max={100}
                      step="0.01"
                      value={line.percent}
                      onChange={setLine(i, 'percent')}
                      error={errors[`lines.${i}.percent`]}
                    />
                    <SelectField
                      label="Of"
                      value={line.percentOfComponentId}
                      onChange={setLine(i, 'percentOfComponentId')}
                      options={[{ value: '', label: 'The monthly gross' }, ...componentOptions]}
                      error={errors[`lines.${i}.percentOfComponentId`]}
                    />
                  </>
                )}
                {line.calcMethod === 'FORMULA' && (
                  <TextField
                    label="Formula"
                    value={line.formula}
                    onChange={setLine(i, 'formula')}
                    error={errors[`lines.${i}.formula`]}
                    maxLength={500}
                    hint="e.g. BASIC * 0.5"
                  />
                )}
              </FormGrid>
              {lines.length > 1 && (
                <div className="mt-2 flex justify-end">
                  <Button
                    variant="ghost"
                    icon={Trash2}
                    onClick={() => setLines((all) => all.filter((_, j) => j !== i))}
                  >
                    Remove
                  </Button>
                </div>
              )}
            </div>
          ))}
          <div>
            <Button variant="secondary" icon={Plus} onClick={() => setLines((all) => [...all, emptyLine()])}>
              Add component
            </Button>
          </div>
        </fieldset>
      </div>
    </Dialog>
  );
}

function PreviewDialog({ structure, onClose }) {
  const [gross, setGross] = useState('50000');
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const { data } = await previewSalaryStructure(structure.id, gross);
      setResult(data);
    } catch (err) {
      setError(err.fieldErrors?.gross ?? err.message);
      setResult(null);
    }
    setBusy(false);
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Try ${structure.name}`}
      description="See how a monthly gross is split. Nothing is saved."
      footer={
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="flex items-end gap-2">
          <TextField
            label="Monthly gross"
            type="number"
            min={1}
            step="0.01"
            value={gross}
            onChange={(e) => setGross(e.target.value)}
          />
          <Button icon={Calculator} onClick={run} loading={busy}>
            Calculate
          </Button>
        </div>
        {error && <Alert tone="error">{error}</Alert>}
        {result && <Breakdown data={result} />}
      </div>
    </Dialog>
  );
}

/** A structure's monthly amounts per component, with totals (also used on the employee salary page). */
export function Breakdown({ data }) {
  const groups = COMPONENT_KINDS.map((k) => ({ ...k, lines: data.lines.filter((l) => l.kind === k.value) })).filter(
    (g) => g.lines.length > 0,
  );
  const total = {
    EARNING: data.totals.earnings,
    DEDUCTION: data.totals.deductions,
    EMPLOYER_CONTRIBUTION: data.totals.employer,
  };
  return (
    <div className="flex flex-col gap-3">
      {data.warnings.map((w) => (
        <Alert key={w} tone="warning">
          {w}
        </Alert>
      ))}
      <Table>
        <TableHead>
          <Th>Component</Th>
          <Th className="text-right">Per month</Th>
        </TableHead>
        <TableBody>
          {groups.map((g) => [
            ...g.lines.map((l) => (
              <Tr key={l.code}>
                <Td>
                  {l.name} <CodeChip>{l.code}</CodeChip>
                </Td>
                <Td className="text-right font-mono tabular-nums">{formatMoney(l.amount)}</Td>
              </Tr>
            )),
            <Tr key={`total-${g.value}`}>
              <Td className="font-semibold text-ink">Total {g.label.toLowerCase()}s</Td>
              <Td className="text-right font-mono font-semibold tabular-nums">{formatMoney(total[g.value])}</Td>
            </Tr>,
          ])}
        </TableBody>
      </Table>
    </div>
  );
}
