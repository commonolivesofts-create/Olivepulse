import { useCallback, useState } from 'react';
import {
  Check,
  FileUp,
  HandCoins,
  Pencil,
  Plus,
  Receipt,
  Save,
  ShieldAlert,
  Undo2,
  X,
} from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { FileList } from '../../components/ui/Attachments.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { FormGrid } from '../../components/ui/FormGrid.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { SearchSelect } from '../../components/ui/SearchSelect.jsx';
import { SelectField } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { CodeChip, Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { TextAreaField } from '../../components/ui/TextAreaField.jsx';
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
  amendPenalty,
  attachPenaltyFile,
  cancelAdjustment,
  createAdjustment,
  createLoan,
  decideAdjustments,
  decideLoan,
  decidePenalty,
  importAdjustments,
  listAdjustments,
  listLoans,
  listPenalties,
  penaltyFileUrl,
  proposePenalty,
  reversePenalty,
} from './payrollApi.js';
import { thisMonth } from './payrollLabels.js';

const TONES = {
  PROPOSED: 'warning',
  PENDING: 'warning',
  APPROVED: 'success',
  ACTIVE: 'success',
  REJECTED: 'neutral',
  CANCELLED: 'neutral',
  REVERSED: 'neutral',
  CLOSED: 'info',
};
const LABELS = {
  PROPOSED: 'Waiting for approval',
  PENDING: 'Waiting for approval',
  APPROVED: 'Approved',
  ACTIVE: 'Active',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled',
  REVERSED: 'Reversed',
  CLOSED: 'Closed',
};
const Status = ({ status, charged }) => (
  <div className="flex flex-wrap gap-1">
    <Badge tone={TONES[status]}>{LABELS[status]}</Badge>
    {charged && <Badge tone="info">Paid out</Badge>}
  </div>
);
const num = (s) => (s === '' || s == null ? null : Number(s));
const Person = ({ p }) => (
  <>
    <span className="font-medium text-ink">{p.displayName}</span> <CodeChip>{p.employeeCode}</CodeChip>
  </>
);

/** /hrms/payroll/entries — manual penalties, one-time adjustments (incl. TDS) and loans (rows 148, 155–157). */
export function PayrollEntriesPage() {
  useDocumentTitle('Penalties, adjustments and loans');
  const { hasPermission } = useAuth();
  const { context, entityId, setEntityId, error } = useActiveEntity();
  const [version, setVersion] = useState(0);
  const [flash, setFlash] = useState(null);
  const done = (message) => {
    setFlash(message);
    setVersion((v) => v + 1);
  };
  const perms = { manage: hasPermission('payroll_entries.manage'), approve: hasPermission('payroll_entries.approve') };
  return (
    <>
      <PageHeader
        eyebrow="HRMS · Payroll"
        title="Penalties, adjustments and loans"
        description="Entries charged in the payroll once approved — each only once. Nobody approves an entry about themselves."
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
          <Penalties entityId={entityId} perms={perms} onDone={done} />
          <Adjustments entityId={entityId} perms={perms} onDone={done} />
          <Loans entityId={entityId} perms={perms} onDone={done} />
        </div>
      )}
    </>
  );
}

/* ---------------- shared bits ---------------- */

function useForm(initial) {
  const [v, setV] = useState(initial);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const set = (field) => (e) => setV((p) => ({ ...p, [field]: e.target.value }));
  const submit = async (call, onDone) => {
    setSaving(true);
    setErrors({});
    setFormError(null);
    try {
      const result = await call();
      onDone(result.message, result);
    } catch (err) {
      setErrors(err.fieldErrors ?? {});
      setFormError(err.message);
      setSaving(false);
    }
  };
  return { v, setV, set, errors, formError, saving, submit, setSaving };
}

function FormDialog({ title, description, f, onClose, onSave, label = 'Save', icon = Save, children }) {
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
          <Button icon={icon} onClick={onSave} loading={f.saving}>
            {label}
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

function PersonField({ entityId, f }) {
  const load = useCallback((signal) => fetchEntityEmployees(entityId, signal), [entityId]);
  const { data: people } = useApiData(load);
  return (
    <SearchSelect
      label="Person"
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
      placeholder="Choose a person"
      error={f.errors.employeeId}
    />
  );
}

/** A remark / reason dialog for approve, reject, reverse and cancel. */
function ReasonDialog({ title, description, required, label, icon, onClose, onSave }) {
  const f = useForm({ remark: '' });
  return (
    <FormDialog
      title={title}
      description={description}
      f={f}
      onClose={onClose}
      onSave={() =>
        f.submit(
          () => onSave(f.v.remark || null),
          () => {},
        )
      }
      label={label}
      icon={icon}
    >
      <TextAreaField
        label={required ? 'Reason' : 'Remark (optional)'}
        value={f.v.remark}
        onChange={f.set('remark')}
        error={f.errors.remark ?? f.errors.reason}
        maxLength={500}
      />
    </FormDialog>
  );
}

/* ---------------- Penalties ---------------- */

function Penalties({ entityId, perms, onDone }) {
  const load = useCallback((signal) => listPenalties(entityId, signal), [entityId]);
  const { data: rows, error, loading } = useApiData(load);
  const [dialog, setDialog] = useState(null);
  const close = () => setDialog(null);
  const finish = (message) => {
    setDialog(null);
    onDone(message);
  };
  return (
    <Panel
      title="Penalties"
      description="Penalties not captured automatically. They need a reason, the policy they are based on, and approval. Amendments and reversals are kept as their own entries."
      icon={ShieldAlert}
      bodyClassName=""
      actions={
        perms.manage && (
          <Button icon={Plus} onClick={() => setDialog({ kind: 'new' })}>
            New penalty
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
      {rows?.length === 0 && <EmptyState icon={ShieldAlert} title="No penalties" />}
      {rows?.length > 0 && (
        <Table stack>
          <TableHead>
            <Th>Person</Th>
            <Th>Date</Th>
            <Th>What</Th>
            <Th className="text-right">Amount</Th>
            <Th>Status</Th>
            <Th>Actions</Th>
          </TableHead>
          <TableBody>
            {rows.map((p) => (
              <Tr key={p.id}>
                <Td>
                  <Person p={p.employee} />
                </Td>
                <Td className="whitespace-nowrap text-ink-muted">{formatDate(p.penaltyDate)}</Td>
                <Td className="text-ink-muted">
                  <span className="text-ink">
                    {p.kind === 'REVERSAL' ? 'Reversal: ' : p.kind === 'AMENDMENT' ? 'Amendment: ' : ''}
                    {p.category}
                  </span>
                  <span className="block text-caption">
                    {p.reason} · {p.policyBasis}
                  </span>
                  {p.attachments.length > 0 && (
                    <div className="mt-1">
                      <FileList
                        files={p.attachments.map((a) => ({
                          id: a.id,
                          name: a.originalName,
                          byteSize: a.byteSize,
                          href: penaltyFileUrl(p.id, a.id),
                        }))}
                      />
                    </div>
                  )}
                </Td>
                <Td className="text-right font-mono tabular-nums">
                  {formatMoney(p.amount)}
                  {p.previousAmount != null && (
                    <span className="block text-caption text-ink-muted">was {formatMoney(p.previousAmount)}</span>
                  )}
                </Td>
                <Td>
                  <Status status={p.status} charged={p.charged} />
                </Td>
                <Td>
                  <div className="flex gap-1">
                    {p.status === 'PROPOSED' && perms.approve && !p.isSelf && (
                      <>
                        <Button
                          variant="ghost"
                          icon={Check}
                          iconOnly
                          label="Approve"
                          onClick={() => setDialog({ kind: 'decide', item: p, decision: 'APPROVE' })}
                        />
                        <Button
                          variant="ghost"
                          icon={X}
                          iconOnly
                          label="Reject"
                          onClick={() => setDialog({ kind: 'decide', item: p, decision: 'REJECT' })}
                        />
                      </>
                    )}
                    {p.status === 'APPROVED' && !p.charged && perms.manage && (
                      <Button
                        variant="ghost"
                        icon={Pencil}
                        iconOnly
                        label="Amend"
                        onClick={() => setDialog({ kind: 'amend', item: p })}
                      />
                    )}
                    {p.status === 'APPROVED' && !p.charged && perms.approve && !p.isSelf && (
                      <Button
                        variant="ghost"
                        icon={Undo2}
                        iconOnly
                        label="Reverse"
                        onClick={() => setDialog({ kind: 'reverse', item: p })}
                      />
                    )}
                  </div>
                </Td>
              </Tr>
            ))}
          </TableBody>
        </Table>
      )}
      {dialog?.kind === 'new' && <PenaltyDialog entityId={entityId} onClose={close} onDone={finish} />}
      {dialog?.kind === 'amend' && <AmendDialog item={dialog.item} onClose={close} onDone={finish} />}
      {dialog?.kind === 'decide' && (
        <ReasonDialog
          title={`${dialog.decision === 'APPROVE' ? 'Approve' : 'Reject'} the penalty for ${dialog.item.employee.displayName}`}
          description={`${dialog.item.category} · ${formatMoney(dialog.item.amount)}`}
          required={dialog.decision === 'REJECT'}
          label={dialog.decision === 'APPROVE' ? 'Approve' : 'Reject'}
          icon={dialog.decision === 'APPROVE' ? Check : X}
          onClose={close}
          onSave={async (remark) =>
            finish((await decidePenalty(dialog.item.id, { decision: dialog.decision, remark })).message)
          }
        />
      )}
      {dialog?.kind === 'reverse' && (
        <ReasonDialog
          title="Reverse the penalty"
          description="It is no longer deducted. The reversal is kept as its own entry."
          required
          label="Reverse"
          icon={Undo2}
          onClose={close}
          onSave={async (reason) => finish((await reversePenalty(dialog.item.id, { reason: reason ?? '' })).message)}
        />
      )}
    </Panel>
  );
}

function PenaltyDialog({ entityId, onClose, onDone }) {
  const f = useForm({ employeeId: '', penaltyDate: '', category: '', amount: '', reason: '', policyBasis: '' });
  const [file, setFile] = useState(null);
  const save = () =>
    f.submit(async () => {
      const result = await proposePenalty({
        entityId: Number(entityId),
        employeeId: num(f.v.employeeId),
        penaltyDate: f.v.penaltyDate,
        category: f.v.category,
        amount: num(f.v.amount),
        reason: f.v.reason,
        policyBasis: f.v.policyBasis,
      });
      if (file) await attachPenaltyFile(result.data.id, file);
      return result;
    }, onDone);
  return (
    <FormDialog
      title="New penalty"
      description="It is deducted only after someone with approval permission approves it."
      f={f}
      onClose={onClose}
      onSave={save}
      label="Send for approval"
    >
      <FormGrid>
        <PersonField entityId={entityId} f={f} />
        <TextField
          label="Date"
          type="date"
          value={f.v.penaltyDate}
          onChange={f.set('penaltyDate')}
          error={f.errors.penaltyDate}
        />
        <TextField
          label="Category"
          value={f.v.category}
          onChange={f.set('category')}
          error={f.errors.category}
          maxLength={50}
          hint="e.g. Uniform, Damage, Misconduct"
        />
        <TextField
          label="Amount"
          type="number"
          min={0}
          step="0.01"
          value={f.v.amount}
          onChange={f.set('amount')}
          error={f.errors.amount}
        />
      </FormGrid>
      <TextAreaField
        label="Reason"
        value={f.v.reason}
        onChange={f.set('reason')}
        error={f.errors.reason}
        maxLength={500}
      />
      <TextField
        label="Policy it is based on"
        value={f.v.policyBasis}
        onChange={f.set('policyBasis')}
        error={f.errors.policyBasis}
        maxLength={500}
        hint="e.g. Staff handbook section 4.2"
      />
      <TextField
        label="Supporting file (optional)"
        type="file"
        onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        hint="A photo, PDF or document, at most 10 MB."
      />
    </FormDialog>
  );
}

function AmendDialog({ item, onClose, onDone }) {
  const f = useForm({ amount: String(item.amount), reason: '' });
  return (
    <FormDialog
      title="Amend the penalty"
      description={`Now ${formatMoney(item.amount)}. The new amount applies once it is approved; until then the current one stays.`}
      f={f}
      onClose={onClose}
      onSave={() => f.submit(() => amendPenalty(item.id, { amount: num(f.v.amount), reason: f.v.reason }), onDone)}
      label="Send for approval"
    >
      <TextField
        label="New amount"
        type="number"
        min={0}
        step="0.01"
        value={f.v.amount}
        onChange={f.set('amount')}
        error={f.errors.amount}
      />
      <TextAreaField
        label="Reason"
        value={f.v.reason}
        onChange={f.set('reason')}
        error={f.errors.reason}
        maxLength={500}
      />
    </FormDialog>
  );
}

/* ---------------- Adjustments ---------------- */

function Adjustments({ entityId, perms, onDone }) {
  const [month, setMonth] = useState(thisMonth());
  const load = useCallback((signal) => listAdjustments(entityId, month, signal), [entityId, month]);
  const { data: rows, error, loading } = useApiData(load);
  const loadTypes = useCallback((signal) => adjustmentTypesApi.list(entityId, signal), [entityId]);
  const { data: types } = useApiData(loadTypes);
  const [dialog, setDialog] = useState(null);
  const [actionError, setActionError] = useState(null);
  const close = () => setDialog(null);
  const finish = (message) => {
    setDialog(null);
    onDone(message);
  };
  const quick = async (call) => {
    setActionError(null);
    try {
      onDone((await call()).message);
    } catch (err) {
      setActionError(err.message);
    }
  };
  const pending = (rows ?? []).filter((r) => r.status === 'PENDING' && !r.isSelf);
  const activeTypes = (types ?? []).filter((t) => t.status === 'ACTIVE');
  return (
    <Panel
      title="Adjustments"
      description="One-time earnings and deductions of a payroll month — bonus, arrears, recovery, TDS. Charged once approved."
      icon={Receipt}
      bodyClassName=""
      actions={
        <>
          <TextField label="Month" hideLabel type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
          {perms.approve && pending.length > 0 && (
            <Button variant="secondary" icon={Check} onClick={() => setDialog({ kind: 'approveAll' })}>
              Approve {pending.length}
            </Button>
          )}
          {perms.manage && activeTypes.length > 0 && (
            <>
              <Button variant="secondary" icon={FileUp} onClick={() => setDialog({ kind: 'import' })}>
                Import Excel
              </Button>
              <Button icon={Plus} onClick={() => setDialog({ kind: 'new' })}>
                New entry
              </Button>
            </>
          )}
        </>
      }
    >
      {error && (
        <Alert tone="error" className="m-3">
          {error.message}
        </Alert>
      )}
      {actionError && (
        <Alert tone="error" className="m-3">
          {actionError}
        </Alert>
      )}
      {types && activeTypes.length === 0 && (
        <Alert tone="info" className="m-3">
          Create adjustment types first (Payroll rules → Adjustment types), e.g. TDS.
        </Alert>
      )}
      {loading && !rows && <Spinner className="p-4" />}
      {rows?.length === 0 && <EmptyState icon={Receipt} title="No entries this month" />}
      {rows?.length > 0 && (
        <Table stack>
          <TableHead>
            <Th>Person</Th>
            <Th>Type</Th>
            <Th className="text-right">Amount</Th>
            <Th>Explanation</Th>
            <Th>Status</Th>
            <Th>Actions</Th>
          </TableHead>
          <TableBody>
            {rows.map((a) => (
              <Tr key={a.id}>
                <Td>
                  <Person p={a.employee} />
                </Td>
                <Td className="text-ink-muted">
                  {a.adjustmentType.name}{' '}
                  <span className="text-caption">
                    ({a.adjustmentType.kind === 'EARNING' ? 'earning' : 'deduction'})
                  </span>
                </Td>
                <Td className="text-right font-mono tabular-nums">{formatMoney(a.amount)}</Td>
                <Td className="text-ink-muted">{a.explanation ?? '—'}</Td>
                <Td>
                  <Status status={a.status} charged={a.charged} />
                </Td>
                <Td>
                  <div className="flex gap-1">
                    {a.status === 'PENDING' && perms.approve && !a.isSelf && (
                      <>
                        <Button
                          variant="ghost"
                          icon={Check}
                          iconOnly
                          label="Approve"
                          onClick={() => quick(() => decideAdjustments({ ids: [a.id], decision: 'APPROVE' }))}
                        />
                        <Button
                          variant="ghost"
                          icon={X}
                          iconOnly
                          label="Reject"
                          onClick={() => quick(() => decideAdjustments({ ids: [a.id], decision: 'REJECT' }))}
                        />
                      </>
                    )}
                    {['PENDING', 'APPROVED'].includes(a.status) && !a.charged && perms.manage && (
                      <Button
                        variant="ghost"
                        icon={Undo2}
                        iconOnly
                        label="Cancel"
                        onClick={() => setDialog({ kind: 'cancel', item: a })}
                      />
                    )}
                  </div>
                </Td>
              </Tr>
            ))}
          </TableBody>
        </Table>
      )}
      {dialog?.kind === 'new' && (
        <AdjustmentDialog entityId={entityId} types={activeTypes} month={month} onClose={close} onDone={finish} />
      )}
      {dialog?.kind === 'import' && (
        <ImportDialog entityId={entityId} types={activeTypes} month={month} onClose={close} onDone={finish} />
      )}
      {dialog?.kind === 'approveAll' && (
        <ReasonDialog
          title={`Approve ${pending.length} entries for ${month}`}
          description="Everything waiting for approval in this list (except your own) is approved."
          label="Approve all"
          icon={Check}
          onClose={close}
          onSave={async () =>
            finish((await decideAdjustments({ ids: pending.map((p) => p.id), decision: 'APPROVE' })).message)
          }
        />
      )}
      {dialog?.kind === 'cancel' && (
        <ReasonDialog
          title="Cancel the entry"
          required
          label="Cancel entry"
          icon={Undo2}
          onClose={close}
          onSave={async (reason) => finish((await cancelAdjustment(dialog.item.id, { reason: reason ?? '' })).message)}
        />
      )}
    </Panel>
  );
}

function AdjustmentDialog({ entityId, types, month, onClose, onDone }) {
  const f = useForm({
    employeeId: '',
    adjustmentTypeId: String(types[0]?.id ?? ''),
    periodMonth: month,
    amount: '',
    explanation: '',
  });
  const save = () =>
    f.submit(
      () =>
        createAdjustment({
          entityId: Number(entityId),
          employeeId: num(f.v.employeeId),
          adjustmentTypeId: num(f.v.adjustmentTypeId),
          periodMonth: f.v.periodMonth,
          amount: num(f.v.amount),
          explanation: f.v.explanation,
        }),
      onDone,
    );
  return (
    <FormDialog title="New adjustment" f={f} onClose={onClose} onSave={save}>
      <FormGrid>
        <PersonField entityId={entityId} f={f} />
        <SelectField
          label="Type"
          value={f.v.adjustmentTypeId}
          onChange={f.set('adjustmentTypeId')}
          options={types.map((t) => ({
            value: String(t.id),
            label: `${t.name} (${t.kind === 'EARNING' ? 'earning' : 'deduction'})`,
          }))}
          error={f.errors.adjustmentTypeId}
        />
        <TextField
          label="Payroll month"
          type="month"
          value={f.v.periodMonth}
          onChange={f.set('periodMonth')}
          error={f.errors.periodMonth}
        />
        <TextField
          label="Amount"
          type="number"
          min={0}
          step="0.01"
          value={f.v.amount}
          onChange={f.set('amount')}
          error={f.errors.amount}
        />
      </FormGrid>
      <TextAreaField
        label="Explanation"
        value={f.v.explanation}
        onChange={f.set('explanation')}
        error={f.errors.explanation}
        maxLength={500}
      />
    </FormDialog>
  );
}

function ImportDialog({ entityId, types, month, onClose, onDone }) {
  const f = useForm({ adjustmentTypeId: String(types[0]?.id ?? ''), periodMonth: month });
  const [file, setFile] = useState(null);
  const [rowErrors, setRowErrors] = useState([]);
  const save = () =>
    f.submit(async () => {
      if (!file)
        throw Object.assign(new Error('Choose the Excel file.'), { fieldErrors: { file: 'Choose the Excel file.' } });
      const result = await importAdjustments({
        entityId: Number(entityId),
        adjustmentTypeId: num(f.v.adjustmentTypeId),
        periodMonth: f.v.periodMonth,
        file,
      });
      if (result.data.errors.length) {
        setRowErrors(result.data.errors);
        throw new Error(result.message);
      }
      return result;
    }, onDone);
  return (
    <FormDialog
      title="Import from Excel"
      description="First sheet, first row headings, then one person per row: A = employee code, B = amount, C = explanation. Every row is checked; nothing is saved while any row is wrong."
      f={f}
      onClose={onClose}
      onSave={save}
      label="Import"
      icon={FileUp}
    >
      <FormGrid>
        <SelectField
          label="Type"
          value={f.v.adjustmentTypeId}
          onChange={f.set('adjustmentTypeId')}
          options={types.map((t) => ({ value: String(t.id), label: t.name }))}
        />
        <TextField
          label="Payroll month"
          type="month"
          value={f.v.periodMonth}
          onChange={f.set('periodMonth')}
          error={f.errors.periodMonth}
        />
        <TextField
          label="Excel file (.xlsx)"
          type="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          error={f.errors.file}
        />
      </FormGrid>
      {rowErrors.length > 0 && (
        <ul className="flex flex-col gap-1 text-small text-danger-text">
          {rowErrors.slice(0, 20).map((e) => (
            <li key={e.rowNo}>
              Row {e.rowNo}
              {e.code ? ` (${e.code})` : ''}: {e.error}
            </li>
          ))}
          {rowErrors.length > 20 && <li>… and {rowErrors.length - 20} more.</li>}
        </ul>
      )}
    </FormDialog>
  );
}

/* ---------------- Loans ---------------- */

function Loans({ entityId, perms, onDone }) {
  const load = useCallback((signal) => listLoans(entityId, signal), [entityId]);
  const { data: rows, error, loading } = useApiData(load);
  const [dialog, setDialog] = useState(null);
  const close = () => setDialog(null);
  const finish = (message) => {
    setDialog(null);
    onDone(message);
  };
  return (
    <Panel
      title="Loans and salary advances"
      description="A monthly instalment is deducted from the start month until the balance is recovered — never more than the balance. The balance goes down when a payroll is locked."
      icon={HandCoins}
      bodyClassName=""
      actions={
        perms.manage && (
          <Button icon={Plus} onClick={() => setDialog({ kind: 'new' })}>
            New loan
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
      {rows?.length === 0 && <EmptyState icon={HandCoins} title="No loans or advances" />}
      {rows?.length > 0 && (
        <Table stack>
          <TableHead>
            <Th>Person</Th>
            <Th>Type</Th>
            <Th className="text-right">Amount</Th>
            <Th className="text-right">Instalment</Th>
            <Th className="text-right">Balance</Th>
            <Th>Status</Th>
            <Th>Actions</Th>
          </TableHead>
          <TableBody>
            {rows.map((l) => (
              <Tr key={l.id}>
                <Td>
                  <Person p={l.employee} />
                  <span className="block text-caption text-ink-muted">{l.reason}</span>
                </Td>
                <Td className="text-ink-muted">
                  {l.loanType === 'ADVANCE' ? 'Salary advance' : 'Loan'}
                  <span className="block text-caption">from {l.startMonth}</span>
                </Td>
                <Td className="text-right font-mono tabular-nums">{formatMoney(l.principal)}</Td>
                <Td className="text-right font-mono tabular-nums">{formatMoney(l.instalment)}</Td>
                <Td className="text-right font-mono tabular-nums">{formatMoney(l.balance)}</Td>
                <Td>
                  <Status status={l.status} />
                </Td>
                <Td>
                  <div className="flex gap-1">
                    {l.status === 'PENDING' && perms.approve && !l.isSelf && (
                      <Button
                        variant="ghost"
                        icon={Check}
                        iconOnly
                        label="Approve"
                        onClick={() => setDialog({ kind: 'decide', item: l, decision: 'APPROVE' })}
                      />
                    )}
                    {['PENDING', 'ACTIVE'].includes(l.status) && perms.approve && l.recovered === 0 && (
                      <Button
                        variant="ghost"
                        icon={X}
                        iconOnly
                        label="Cancel"
                        onClick={() => setDialog({ kind: 'decide', item: l, decision: 'CANCEL' })}
                      />
                    )}
                  </div>
                </Td>
              </Tr>
            ))}
          </TableBody>
        </Table>
      )}
      {dialog?.kind === 'new' && <LoanDialog entityId={entityId} onClose={close} onDone={finish} />}
      {dialog?.kind === 'decide' && (
        <ReasonDialog
          title={dialog.decision === 'APPROVE' ? 'Approve the loan' : 'Cancel the loan'}
          description={`${dialog.item.employee.displayName} · ${formatMoney(dialog.item.principal)}, ${formatMoney(dialog.item.instalment)} a month`}
          required={dialog.decision !== 'APPROVE'}
          label={dialog.decision === 'APPROVE' ? 'Approve' : 'Cancel loan'}
          icon={dialog.decision === 'APPROVE' ? Check : X}
          onClose={close}
          onSave={async (remark) =>
            finish((await decideLoan(dialog.item.id, { decision: dialog.decision, remark })).message)
          }
        />
      )}
    </Panel>
  );
}

function LoanDialog({ entityId, onClose, onDone }) {
  const f = useForm({
    employeeId: '',
    loanType: 'LOAN',
    principal: '',
    instalment: '',
    startMonth: thisMonth(),
    reason: '',
  });
  const save = () =>
    f.submit(
      () =>
        createLoan({
          entityId: Number(entityId),
          employeeId: num(f.v.employeeId),
          loanType: f.v.loanType,
          principal: num(f.v.principal),
          instalment: num(f.v.instalment),
          startMonth: f.v.startMonth,
          reason: f.v.reason,
        }),
      onDone,
    );
  return (
    <FormDialog
      title="New loan or advance"
      description="Instalments start once it is approved."
      f={f}
      onClose={onClose}
      onSave={save}
      label="Send for approval"
    >
      <FormGrid>
        <PersonField entityId={entityId} f={f} />
        <SelectField
          label="Type"
          value={f.v.loanType}
          onChange={f.set('loanType')}
          options={[
            { value: 'LOAN', label: 'Loan' },
            { value: 'ADVANCE', label: 'Salary advance' },
          ]}
        />
        <TextField
          label="Amount"
          type="number"
          min={0}
          step="0.01"
          value={f.v.principal}
          onChange={f.set('principal')}
          error={f.errors.principal}
        />
        <TextField
          label="Monthly instalment"
          type="number"
          min={0}
          step="0.01"
          value={f.v.instalment}
          onChange={f.set('instalment')}
          error={f.errors.instalment}
        />
        <TextField
          label="First month"
          type="month"
          value={f.v.startMonth}
          onChange={f.set('startMonth')}
          error={f.errors.startMonth}
        />
      </FormGrid>
      <TextAreaField
        label="Reason"
        value={f.v.reason}
        onChange={f.set('reason')}
        error={f.errors.reason}
        maxLength={500}
      />
    </FormDialog>
  );
}
