import { useCallback, useState } from 'react';
import {
  Banknote,
  Calculator,
  Check,
  ChevronDown,
  ChevronUp,
  DoorOpen,
  Plus,
  RefreshCw,
  X,
} from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { FormGrid } from '../../components/ui/FormGrid.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { SearchSelect } from '../../components/ui/SearchSelect.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { CodeChip, Table, TableBody, TableGroupRow, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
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
  createSettlement,
  decideSettlement,
  fetchSettlementBalances,
  listSettlements,
  updateSettlement,
} from './payrollApi.js';
import { SETTLEMENT_STATUS } from './payrollLabels.js';

const num = (s) => (s === '' || s == null ? 0 : Number(s));

/** /hrms/payroll/settlements — full and final settlement on exit (row 168, decisions 6–8). */
export function SettlementsPage() {
  useDocumentTitle('Full and final settlement');
  const { hasPermission } = useAuth();
  const { context, entityId, setEntityId, error } = useActiveEntity();
  const [version, setVersion] = useState(0);
  const [flash, setFlash] = useState(null);
  const [creating, setCreating] = useState(false);
  const done = (message) => {
    setCreating(false);
    setFlash(message);
    setVersion((v) => v + 1);
  };
  return (
    <>
      <PageHeader
        eyebrow="HRMS · Payroll"
        title="Full and final settlement"
        description="On exit: salary up to the last day, leave encashed at Basic ÷ 26 a day, open loans recovered, plus any other dues. Once approved, the person is paid by the settlement, not by that month's payroll."
        actions={
          <>
            <EntitySwitcher context={context} entityId={entityId} onChange={setEntityId} />
            {hasPermission('final_settlements.manage') && entityId && (
              <Button variant="ink" icon={Plus} onClick={() => setCreating(true)}>
                New settlement
              </Button>
            )}
          </>
        }
      />
      {error && <Alert tone="error">{error.message}</Alert>}
      {flash && (
        <Alert tone="success" className="mb-4">
          {flash}
        </Alert>
      )}
      {entityId && <List key={`${entityId}-${version}`} entityId={entityId} onDone={done} />}
      {creating && <SettlementDialog entityId={entityId} onClose={() => setCreating(false)} onDone={done} />}
    </>
  );
}

function List({ entityId, onDone }) {
  const { hasPermission } = useAuth();
  const load = useCallback((signal) => listSettlements(entityId, signal), [entityId]);
  const { data: rows, error, loading } = useApiData(load);
  const [open, setOpen] = useState(null);
  const [dialog, setDialog] = useState(null);
  const canApprove = hasPermission('final_settlements.approve');
  const canManage = hasPermission('final_settlements.manage');
  return (
    <Panel title="Settlements" icon={DoorOpen} bodyClassName="">
      {error && (
        <Alert tone="error" className="m-3">
          {error.message}
        </Alert>
      )}
      {loading && !rows && <Spinner className="p-4" />}
      {rows?.length === 0 && <EmptyState icon={DoorOpen} title="No settlements" />}
      {rows?.length > 0 && (
        <Table stack>
          <TableHead>
            <Th>Person</Th>
            <Th>Exit date</Th>
            <Th className="text-right">Salary</Th>
            <Th className="text-right">Leave encashed</Th>
            <Th className="text-right">Loan recovered</Th>
            <Th className="text-right">Net</Th>
            <Th>Status</Th>
            <Th>Actions</Th>
          </TableHead>
          <TableBody>
            {rows.flatMap((s) => [
              <Tr key={s.id}>
                <Td>
                  <span className="font-medium text-ink">{s.employee.displayName}</span>{' '}
                  <CodeChip>{s.employee.employeeCode}</CodeChip>
                  <span className="block text-caption text-ink-muted">{s.reason}</span>
                </Td>
                <Td className="whitespace-nowrap text-ink-muted">{formatDate(s.exitDate)}</Td>
                <Td className="text-right font-mono tabular-nums">{formatMoney(s.salaryDue)}</Td>
                <Td className="text-right font-mono tabular-nums">
                  {formatMoney(s.leaveEncashmentAmount)}
                  {s.leaveEncashmentDays > 0 && (
                    <span className="block text-caption text-ink-muted">{s.leaveEncashmentDays} days</span>
                  )}
                </Td>
                <Td className="text-right font-mono tabular-nums">{formatMoney(s.loanRecovery)}</Td>
                <Td className="text-right font-mono font-semibold tabular-nums">{formatMoney(s.netAmount)}</Td>
                <Td>
                  <Badge tone={SETTLEMENT_STATUS[s.status].tone}>{SETTLEMENT_STATUS[s.status].label}</Badge>
                  {s.paidOn && <span className="block text-caption text-ink-muted">{formatDate(s.paidOn)}</span>}
                </Td>
                <Td>
                  <div className="flex gap-1">
                    <Button
                      variant="ghost"
                      icon={open === s.id ? ChevronUp : ChevronDown}
                      iconOnly
                      label="Details"
                      onClick={() => setOpen(open === s.id ? null : s.id)}
                    />
                    {s.status === 'DRAFT' && canManage && (
                      <Button
                        variant="ghost"
                        icon={RefreshCw}
                        iconOnly
                        label="Work out again"
                        onClick={() => setDialog({ kind: 'edit', item: s })}
                      />
                    )}
                    {s.status === 'DRAFT' && canApprove && !s.isSelf && (
                      <Button
                        variant="ghost"
                        icon={Check}
                        iconOnly
                        label="Approve"
                        onClick={() => setDialog({ kind: 'APPROVE', item: s })}
                      />
                    )}
                    {s.status === 'APPROVED' && canApprove && !s.isSelf && (
                      <Button
                        variant="ghost"
                        icon={Banknote}
                        iconOnly
                        label="Mark paid"
                        onClick={() => setDialog({ kind: 'PAID', item: s })}
                      />
                    )}
                    {['DRAFT', 'APPROVED'].includes(s.status) && canApprove && !s.isSelf && (
                      <Button
                        variant="ghost"
                        icon={X}
                        iconOnly
                        label="Cancel"
                        onClick={() => setDialog({ kind: 'CANCEL', item: s })}
                      />
                    )}
                  </div>
                </Td>
              </Tr>,
              open === s.id && (
                <TableGroupRow key={`${s.id}-details`} colSpan={8}>
                  <Details s={s} />
                </TableGroupRow>
              ),
            ])}
          </TableBody>
        </Table>
      )}
      {dialog?.kind === 'edit' && (
        <SettlementDialog
          entityId={entityId}
          item={dialog.item}
          onClose={() => setDialog(null)}
          onDone={(m) => (setDialog(null), onDone(m))}
        />
      )}
      {['APPROVE', 'PAID', 'CANCEL'].includes(dialog?.kind) && (
        <DecisionDialog
          decision={dialog.kind}
          item={dialog.item}
          onClose={() => setDialog(null)}
          onDone={(m) => (setDialog(null), onDone(m))}
        />
      )}
    </Panel>
  );
}

function Details({ s }) {
  const d = s.details;
  return (
    <div className="flex flex-col gap-2 text-small">
      {(d.exceptions ?? []).length > 0 && (
        <Alert tone="warning">
          {d.exceptions.map((e) => (
            <span key={e.code} className="block">
              {e.message}
            </span>
          ))}
        </Alert>
      )}
      <p className="text-ink-muted">
        Paid until {formatDate(d.period.paidUntil)} of the {formatDate(d.period.fromDate)} –{' '}
        {formatDate(d.period.toDate)} period
        {d.basicMonthly != null && ` · Basic ${formatMoney(d.basicMonthly)} a month`}
      </p>
      <ul className="flex flex-col gap-0.5">
        {d.salaryLines.map((l, i) => (
          <li key={i} className="flex justify-between gap-3">
            <span className="text-ink">
              {l.lineType === 'DEDUCTION' ? '− ' : ''}
              {l.label}
            </span>
            <span className="font-mono tabular-nums">{formatMoney(l.amount)}</span>
          </li>
        ))}
        {d.encash.map((e) => (
          <li key={e.leaveTypeId} className="flex justify-between gap-3">
            <span className="text-ink">
              + {e.name}: {e.days} days × {formatMoney(e.rate)}
            </span>
            <span className="font-mono tabular-nums">{formatMoney(e.amount)}</span>
          </li>
        ))}
        {d.loans.map((l) => (
          <li key={l.id} className="flex justify-between gap-3">
            <span className="text-ink">− {l.type === 'ADVANCE' ? 'Salary advance' : 'Loan'} balance</span>
            <span className="font-mono tabular-nums">{formatMoney(l.balance)}</span>
          </li>
        ))}
        {s.otherEarnings > 0 && (
          <li className="flex justify-between gap-3">
            <span className="text-ink">+ Other dues</span>
            <span className="font-mono tabular-nums">{formatMoney(s.otherEarnings)}</span>
          </li>
        )}
        {s.otherDeductions > 0 && (
          <li className="flex justify-between gap-3">
            <span className="text-ink">− Other recoveries</span>
            <span className="font-mono tabular-nums">{formatMoney(s.otherDeductions)}</span>
          </li>
        )}
      </ul>
      {d.otherNote && <p className="text-ink-muted">{d.otherNote}</p>}
    </div>
  );
}

function SettlementDialog({ entityId, item, onClose, onDone }) {
  const loadPeople = useCallback((signal) => fetchEntityEmployees(entityId, signal), [entityId]);
  const { data: people } = useApiData(loadPeople);
  const [v, setV] = useState({
    employeeId: item ? String(item.employee.id) : '',
    exitDate: item?.exitDate ?? '',
    reason: item?.reason ?? '',
    otherEarnings: item ? String(item.otherEarnings || '') : '',
    otherDeductions: item ? String(item.otherDeductions || '') : '',
    otherNote: item?.details.otherNote ?? '',
  });
  const [encash, setEncash] = useState(
    Object.fromEntries((item?.details.encash ?? []).map((e) => [e.leaveTypeId, String(e.days)])),
  );
  const [balances, setBalances] = useState(null);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const set = (field) => (e) => setV((p) => ({ ...p, [field]: e.target.value }));
  const loadBalances = async () => {
    if (!v.employeeId || !v.exitDate) return setFormError('Choose the person and the exit date first.');
    setFormError(null);
    try {
      const { data } = await fetchSettlementBalances({ entityId, employeeId: v.employeeId, exitDate: v.exitDate });
      setBalances(data);
    } catch (err) {
      setFormError(err.message);
    }
    return undefined;
  };
  const save = async () => {
    setSaving(true);
    setErrors({});
    setFormError(null);
    const body = {
      exitDate: v.exitDate,
      reason: v.reason,
      encash: Object.entries(encash)
        .filter(([, days]) => num(days) > 0)
        .map(([leaveTypeId, days]) => ({ leaveTypeId: Number(leaveTypeId), days: num(days) })),
      otherEarnings: num(v.otherEarnings),
      otherDeductions: num(v.otherDeductions),
      otherNote: v.otherNote || null,
    };
    try {
      const { message } = item
        ? await updateSettlement(item.id, body)
        : await createSettlement({ ...body, entityId: Number(entityId), employeeId: Number(v.employeeId) });
      onDone(message);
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
      title={item ? `Work out again for ${item.employee.displayName}` : 'New full and final settlement'}
      description="Worked out from attendance up to the exit date, the approved salary and the leave balances. Saved as a draft."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button icon={Calculator} onClick={save} loading={saving}>
            Work out
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {formError && <Alert tone="error">{formError}</Alert>}
        <FormGrid>
          {item ? (
            <TextField label="Person" value={item.employee.displayName} disabled />
          ) : (
            <SearchSelect
              label="Person"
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
              placeholder="Choose a person"
              error={errors.employeeId}
            />
          )}
          <TextField
            label="Last working day (exit date)"
            type="date"
            value={v.exitDate}
            onChange={set('exitDate')}
            error={errors.exitDate}
          />
        </FormGrid>
        <TextAreaField
          label="Reason for leaving"
          value={v.reason}
          onChange={set('reason')}
          error={errors.reason}
          maxLength={500}
        />
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-small font-semibold text-ink">Leave to encash (Basic ÷ 26 a day)</legend>
          <div>
            <Button variant="secondary" onClick={loadBalances}>
              Show leave balances
            </Button>
          </div>
          {balances?.length === 0 && <p className="text-small text-ink-muted">No paid leave types.</p>}
          {balances?.map((b) => (
            <TextField
              key={b.leaveTypeId}
              label={`${b.name} (${b.code}) — ${b.balance} days left`}
              type="number"
              min={0}
              max={b.balance}
              step={0.5}
              value={encash[b.leaveTypeId] ?? ''}
              onChange={(e) => setEncash((p) => ({ ...p, [b.leaveTypeId]: e.target.value }))}
            />
          ))}
          {errors.encash && <p className="text-small text-danger-text">{errors.encash}</p>}
        </fieldset>
        <FormGrid>
          <TextField
            label="Other dues (optional)"
            type="number"
            min={0}
            step="0.01"
            value={v.otherEarnings}
            onChange={set('otherEarnings')}
            error={errors.otherEarnings}
            hint="e.g. a bonus still owed"
          />
          <TextField
            label="Other recoveries (optional)"
            type="number"
            min={0}
            step="0.01"
            value={v.otherDeductions}
            onChange={set('otherDeductions')}
            error={errors.otherDeductions}
            hint="e.g. notice-period shortfall, assets not returned"
          />
        </FormGrid>
        <TextField
          label="Note on other dues / recoveries (optional)"
          value={v.otherNote}
          onChange={set('otherNote')}
          maxLength={500}
        />
      </div>
    </Dialog>
  );
}

const DECISION_TEXT = {
  APPROVE: {
    title: 'Approve the settlement',
    label: 'Approve',
    icon: Check,
    description: 'The encashed days leave the leave balance and the person is left out of that month’s payroll.',
  },
  PAID: {
    title: 'Mark the settlement as paid',
    label: 'Mark paid',
    icon: Banknote,
    description: 'Open loans included in it are closed.',
  },
  CANCEL: {
    title: 'Cancel the settlement',
    label: 'Cancel settlement',
    icon: X,
    description: 'Encashed days go back to the leave balance.',
  },
};

function DecisionDialog({ decision, item, onClose, onDone }) {
  const d = DECISION_TEXT[decision];
  const [paidOn, setPaidOn] = useState(new Date().toISOString().slice(0, 10));
  const [remark, setRemark] = useState('');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    setErrors({});
    setFormError(null);
    try {
      const { message } = await decideSettlement(item.id, {
        decision,
        paidOn: decision === 'PAID' ? paidOn : null,
        remark: remark || null,
      });
      onDone(message);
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
      title={`${d.title}: ${item.employee.displayName}`}
      description={`${d.description} Net ${formatMoney(item.netAmount)}.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Back
          </Button>
          <Button icon={d.icon} variant={decision === 'CANCEL' ? 'danger' : 'primary'} onClick={save} loading={saving}>
            {d.label}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {formError && <Alert tone="error">{formError}</Alert>}
        {decision === 'PAID' && (
          <TextField
            label="Paid on"
            type="date"
            value={paidOn}
            onChange={(e) => setPaidOn(e.target.value)}
            error={errors.paidOn}
          />
        )}
        <TextAreaField
          label={decision === 'CANCEL' ? 'Reason' : 'Remark (optional)'}
          value={remark}
          onChange={(e) => setRemark(e.target.value)}
          error={errors.remark}
          maxLength={500}
        />
      </div>
    </Dialog>
  );
}
