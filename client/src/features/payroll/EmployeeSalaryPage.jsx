import { useCallback, useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { History, IdCard, Lock, PauseCircle, PlayCircle, Plus, Save, Wallet } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { BackLink } from '../../components/ui/BackLink.jsx';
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
import { Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { TextAreaField } from '../../components/ui/TextAreaField.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDate, formatDateTime, formatMoney } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import { Breakdown } from './PayrollSetupPage.jsx';
import {
  fetchEmployeeSalary,
  holdSalary,
  listSalaryStructures,
  proposeSalary,
  releaseSalaryHold,
  savePayrollProfile,
} from './payrollApi.js';
import { CHANGE_TYPES, changeLabel, thisMonth } from './payrollLabels.js';

const STATUS_TONE = { APPROVED: 'success', PENDING: 'warning', REJECTED: 'neutral' };
const STATUS_LABEL = { APPROVED: 'Approved', PENDING: 'Waiting for approval', REJECTED: 'Rejected' };

/** /hrms/payroll/salaries/:employeeId?entityId= — one person's salary, history, holds and payroll profile. */
export function EmployeeSalaryPage() {
  const { employeeId } = useParams();
  const [params] = useSearchParams();
  const entityId = params.get('entityId');
  return (
    <>
      <BackLink to="/hrms/payroll/salaries">Employee salaries</BackLink>
      {entityId ? (
        <Salary entityId={entityId} employeeId={employeeId} />
      ) : (
        <Alert tone="error">Open this page from Employee salaries.</Alert>
      )}
    </>
  );
}

function Salary({ entityId, employeeId }) {
  const { hasPermission } = useAuth();
  const canManage = hasPermission('salaries.manage');
  const load = useCallback((signal) => fetchEmployeeSalary(employeeId, entityId, signal), [employeeId, entityId]);
  const { data, error, loading, reload } = useApiData(load);
  const [dialog, setDialog] = useState(null);
  const [flash, setFlash] = useState(null);
  useDocumentTitle(data ? `Salary · ${data.employee.displayName}` : 'Salary');
  const done = (message) => {
    setDialog(null);
    setFlash(message);
    reload();
  };

  if (error) return <Alert tone="error">{error.message}</Alert>;
  if (loading && !data) return <Spinner className="p-4" />;
  if (!data) return null;
  const activeHold = data.holds.find((h) => !h.releasedAt);
  const hasPending = data.history.some((h) => h.status === 'PENDING');
  const hasSalary = data.history.some((h) => h.status === 'APPROVED');

  return (
    <>
      <PageHeader
        eyebrow={`HRMS · Payroll · ${data.entity.name}`}
        title={data.employee.displayName}
        description="Confidential: only people with salary permission see this page."
        actions={
          canManage && (
            <>
              {activeHold ? (
                <Button
                  variant="secondary"
                  icon={PlayCircle}
                  onClick={() => setDialog({ kind: 'release', hold: activeHold })}
                >
                  Release salary
                </Button>
              ) : (
                <Button variant="secondary" icon={PauseCircle} onClick={() => setDialog({ kind: 'hold' })}>
                  Hold salary
                </Button>
              )}
              <Button icon={Plus} onClick={() => setDialog({ kind: 'propose' })} disabled={hasPending}>
                {hasSalary ? 'Revise salary' : 'Set salary'}
              </Button>
            </>
          )
        }
      />
      {flash && (
        <Alert tone="success" className="mb-4">
          {flash}
        </Alert>
      )}
      {activeHold && (
        <Alert tone="warning" className="mb-4">
          Salary on hold from {activeHold.fromMonth}: {activeHold.reason}
        </Alert>
      )}
      {hasPending && canManage && (
        <Alert tone="info" className="mb-4">
          A change is waiting for approval, so no new change can be proposed until it is decided.
        </Alert>
      )}
      <div className="op-page">
        <Panel title="Current salary" icon={Wallet}>
          {data.current ? (
            <Breakdown data={data.current} />
          ) : (
            <EmptyState icon={Wallet} title="No approved salary">
              {canManage ? 'Set the salary; it applies once it is approved.' : 'Nothing approved yet.'}
            </EmptyState>
          )}
        </Panel>

        <Panel title="History" icon={History} bodyClassName="">
          {data.history.length === 0 ? (
            <EmptyState icon={History} title="No salary changes yet" />
          ) : (
            <Table stack>
              <TableHead>
                <Th>From</Th>
                <Th>Change</Th>
                <Th className="text-right">Monthly gross</Th>
                <Th>Reason</Th>
                <Th>Status</Th>
              </TableHead>
              <TableBody>
                {data.history.map((h) => (
                  <Tr key={h.id}>
                    <Td className="whitespace-nowrap text-ink-muted">
                      {formatDate(h.effectiveFrom)}
                      {h.effectiveTo && <span className="block text-caption">until {formatDate(h.effectiveTo)}</span>}
                    </Td>
                    <Td className="text-ink-muted">
                      {changeLabel(h.changeType)} · {h.structure?.code}
                    </Td>
                    <Td className="text-right font-mono tabular-nums">
                      {formatMoney(h.baseAmount)}
                      {h.changePercent != null && (
                        <span className="block text-caption text-ink-muted">
                          was {formatMoney(h.previousAmount)} ({h.changePercent > 0 ? '+' : ''}
                          {h.changePercent}%)
                        </span>
                      )}
                    </Td>
                    <Td className="text-ink-muted">
                      {h.reason}
                      <span className="block text-caption">
                        Proposed by {h.createdBy?.displayName ?? '—'}
                        {h.approvedBy && ` · decided by ${h.approvedBy.displayName}, ${formatDateTime(h.approvedAt)}`}
                      </span>
                    </Td>
                    <Td>
                      <Badge tone={STATUS_TONE[h.status]}>{STATUS_LABEL[h.status]}</Badge>
                    </Td>
                  </Tr>
                ))}
              </TableBody>
            </Table>
          )}
        </Panel>

        <Profile data={data} canManage={canManage} onEdit={() => setDialog({ kind: 'profile' })} />

        {data.holds.length > 0 && (
          <Panel title="Holds" icon={PauseCircle} bodyClassName="">
            <Table stack>
              <TableHead>
                <Th>From month</Th>
                <Th>Reason</Th>
                <Th>Released</Th>
              </TableHead>
              <TableBody>
                {data.holds.map((h) => (
                  <Tr key={h.id}>
                    <Td className="font-mono">{h.fromMonth}</Td>
                    <Td className="text-ink-muted">{h.reason}</Td>
                    <Td className="text-ink-muted">
                      {h.releasedAt ? `${formatDateTime(h.releasedAt)} — ${h.releaseReason}` : 'Still on hold'}
                    </Td>
                  </Tr>
                ))}
              </TableBody>
            </Table>
          </Panel>
        )}
      </div>

      {dialog?.kind === 'propose' && (
        <ProposeDialog
          data={data}
          entityId={entityId}
          hasSalary={hasSalary}
          onClose={() => setDialog(null)}
          onSaved={done}
        />
      )}
      {dialog?.kind === 'hold' && (
        <HoldDialog data={data} entityId={entityId} onClose={() => setDialog(null)} onSaved={done} />
      )}
      {dialog?.kind === 'release' && (
        <ReleaseDialog hold={dialog.hold} onClose={() => setDialog(null)} onSaved={done} />
      )}
      {dialog?.kind === 'profile' && (
        <ProfileDialog data={data} entityId={entityId} onClose={() => setDialog(null)} onSaved={done} />
      )}
    </>
  );
}

function Profile({ data, canManage, onEdit }) {
  const p = data.profile;
  const rows = [
    ['PAN', p.pan],
    ['UAN (PF)', p.uan],
    ['ESIC number', p.esicNo],
    [
      'Applies',
      [p.pfApplicable && 'PF', p.esicApplicable && 'ESIC', p.ptApplicable && 'Professional tax']
        .filter(Boolean)
        .join(', ') || 'None',
    ],
    ['Bank', p.bankName],
    ['Account number', p.hasBankAccount ? `•••• ${p.bankAccountHint}` : null],
    ['IFSC', p.ifsc],
    ['Account holder', p.accountHolder],
  ];
  return (
    <Panel
      title="Payroll profile"
      icon={IdCard}
      actions={
        canManage && (
          <Button variant="secondary" icon={Save} onClick={onEdit}>
            Edit
          </Button>
        )
      }
    >
      <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-3 border-b border-line py-1.5">
            <dt className="text-small text-ink-muted">{label}</dt>
            <dd className="font-mono text-small text-ink">{value || '—'}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}

function useForm(initial) {
  const [v, setV] = useState(initial);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const set = (field) => (e) => setV((p) => ({ ...p, [field]: e.target.value }));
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
  return { v, setV, set, errors, formError, saving, submit };
}

function Footer({ onClose, onSave, saving, label = 'Save', icon = Save }) {
  return (
    <>
      <Button variant="secondary" onClick={onClose}>
        Cancel
      </Button>
      <Button icon={icon} onClick={onSave} loading={saving}>
        {label}
      </Button>
    </>
  );
}

function ProposeDialog({ data, entityId, hasSalary, onClose, onSaved }) {
  const loadStructures = useCallback((signal) => listSalaryStructures(entityId, signal), [entityId]);
  const { data: structures } = useApiData(loadStructures);
  const active = (structures ?? []).filter((s) => s.status === 'ACTIVE');
  const f = useForm({
    structureId: '',
    baseAmount: '',
    effectiveFrom: '',
    changeType: hasSalary ? 'INCREASE' : 'INITIAL',
    reason: '',
  });
  const structureId = f.v.structureId || (active[0] ? String(active[0].id) : '');
  const save = () =>
    f.submit(
      () =>
        proposeSalary({
          entityId: Number(entityId),
          employeeId: Number(data.employee.id),
          structureId: Number(structureId),
          baseAmount: Number(f.v.baseAmount),
          effectiveFrom: f.v.effectiveFrom,
          changeType: f.v.changeType,
          reason: f.v.reason,
        }),
      onSaved,
    );
  return (
    <Dialog
      open
      onClose={onClose}
      title={hasSalary ? 'Revise salary' : 'Set salary'}
      description="The change applies only after someone with approval permission approves it. Approved history is never changed."
      footer={<Footer onClose={onClose} onSave={save} saving={f.saving} label="Send for approval" />}
    >
      <div className="flex flex-col gap-3">
        {f.formError && <Alert tone="error">{f.formError}</Alert>}
        {structures && active.length === 0 && (
          <Alert tone="warning">Create an active salary structure first (Payroll → Salary setup).</Alert>
        )}
        <FormGrid>
          <SelectField
            label="Kind of change"
            value={f.v.changeType}
            onChange={f.set('changeType')}
            options={CHANGE_TYPES.filter((c) => (hasSalary ? c.value !== 'INITIAL' : c.value === 'INITIAL'))}
            error={f.errors.changeType}
          />
          <SelectField
            label="Salary structure"
            value={structureId}
            onChange={f.set('structureId')}
            options={active.map((s) => ({ value: String(s.id), label: `${s.name} (${s.code})` }))}
            error={f.errors.structureId}
          />
          <TextField
            label="Monthly gross"
            type="number"
            min={1}
            step="0.01"
            value={f.v.baseAmount}
            onChange={f.set('baseAmount')}
            error={f.errors.baseAmount}
            hint={data.current ? `Now ${formatMoney(data.current.gross)}` : undefined}
          />
          <TextField
            label="From"
            type="date"
            value={f.v.effectiveFrom}
            onChange={f.set('effectiveFrom')}
            error={f.errors.effectiveFrom}
          />
        </FormGrid>
        <TextAreaField
          label="Reason"
          value={f.v.reason}
          onChange={f.set('reason')}
          error={f.errors.reason}
          maxLength={500}
        />
      </div>
    </Dialog>
  );
}

function HoldDialog({ data, entityId, onClose, onSaved }) {
  const f = useForm({ fromMonth: thisMonth(), reason: '' });
  const save = () =>
    f.submit(
      () =>
        holdSalary({
          entityId: Number(entityId),
          employeeId: Number(data.employee.id),
          fromMonth: f.v.fromMonth,
          reason: f.v.reason,
        }),
      onSaved,
    );
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Hold the salary of ${data.employee.displayName}`}
      description="A held salary is still calculated, but it is not paid or exported until it is released."
      footer={<Footer onClose={onClose} onSave={save} saving={f.saving} label="Hold salary" icon={Lock} />}
    >
      <div className="flex flex-col gap-3">
        {f.formError && <Alert tone="error">{f.formError}</Alert>}
        <TextField
          label="From month"
          type="month"
          value={f.v.fromMonth}
          onChange={f.set('fromMonth')}
          error={f.errors.fromMonth}
        />
        <TextAreaField
          label="Reason"
          value={f.v.reason}
          onChange={f.set('reason')}
          error={f.errors.reason}
          maxLength={500}
        />
      </div>
    </Dialog>
  );
}

function ReleaseDialog({ hold, onClose, onSaved }) {
  const f = useForm({ reason: '' });
  const save = () => f.submit(() => releaseSalaryHold(hold.id, { reason: f.v.reason }), onSaved);
  return (
    <Dialog
      open
      onClose={onClose}
      title="Release the salary"
      description={`On hold from ${hold.fromMonth}: ${hold.reason}`}
      footer={<Footer onClose={onClose} onSave={save} saving={f.saving} label="Release" icon={PlayCircle} />}
    >
      <div className="flex flex-col gap-3">
        {f.formError && <Alert tone="error">{f.formError}</Alert>}
        <TextAreaField
          label="Reason"
          value={f.v.reason}
          onChange={f.set('reason')}
          error={f.errors.reason}
          maxLength={500}
        />
      </div>
    </Dialog>
  );
}

function ProfileDialog({ data, entityId, onClose, onSaved }) {
  const p = data.profile;
  const f = useForm({
    pan: p.pan ?? '',
    uan: p.uan ?? '',
    esicNo: p.esicNo ?? '',
    pfApplicable: p.pfApplicable,
    esicApplicable: p.esicApplicable,
    ptApplicable: p.ptApplicable,
    bankName: p.bankName ?? '',
    bankAccount: '',
    removeAccount: false,
    ifsc: p.ifsc ?? '',
    accountHolder: p.accountHolder ?? '',
  });
  const flag = (field) => (checked) => f.setV((x) => ({ ...x, [field]: checked }));
  const save = () =>
    f.submit(() => {
      const { bankAccount, removeAccount, ...rest } = f.v;
      return savePayrollProfile(data.employee.id, {
        entityId: Number(entityId),
        ...rest,
        // Left empty = keep the saved number.
        ...(removeAccount ? { bankAccount: null } : bankAccount ? { bankAccount } : {}),
      });
    }, onSaved);
  return (
    <Dialog
      open
      onClose={onClose}
      title="Payroll profile"
      description="Statutory numbers and the bank account salary is paid into. The account number is stored encrypted and only its last 4 digits are ever shown."
      footer={<Footer onClose={onClose} onSave={save} saving={f.saving} />}
    >
      <div className="flex flex-col gap-3">
        {f.formError && <Alert tone="error">{f.formError}</Alert>}
        <FormGrid>
          <TextField label="PAN" value={f.v.pan} onChange={f.set('pan')} error={f.errors.pan} maxLength={10} />
          <TextField label="UAN (PF)" value={f.v.uan} onChange={f.set('uan')} error={f.errors.uan} maxLength={12} />
          <TextField
            label="ESIC number"
            value={f.v.esicNo}
            onChange={f.set('esicNo')}
            error={f.errors.esicNo}
            maxLength={17}
          />
        </FormGrid>
        <Checkbox label="PF applies" checked={f.v.pfApplicable} onChange={flag('pfApplicable')} />
        <Checkbox label="ESIC applies" checked={f.v.esicApplicable} onChange={flag('esicApplicable')} />
        <Checkbox label="Professional tax applies" checked={f.v.ptApplicable} onChange={flag('ptApplicable')} />
        <FormGrid>
          <TextField
            label="Bank"
            value={f.v.bankName}
            onChange={f.set('bankName')}
            error={f.errors.bankName}
            maxLength={100}
          />
          <TextField
            label={p.hasBankAccount ? `New account number (now •••• ${p.bankAccountHint})` : 'Account number'}
            value={f.v.bankAccount}
            onChange={f.set('bankAccount')}
            error={f.errors.bankAccount}
            maxLength={18}
            inputMode="numeric"
            autoComplete="off"
            hint={p.hasBankAccount ? 'Leave empty to keep the saved number.' : undefined}
            disabled={!data.canEncryptBankAccount || f.v.removeAccount}
          />
          <TextField label="IFSC" value={f.v.ifsc} onChange={f.set('ifsc')} error={f.errors.ifsc} maxLength={11} />
          <TextField
            label="Account holder"
            value={f.v.accountHolder}
            onChange={f.set('accountHolder')}
            error={f.errors.accountHolder}
            maxLength={150}
          />
        </FormGrid>
        {!data.canEncryptBankAccount && (
          <Alert tone="warning">
            Bank account numbers cannot be saved yet: PAYROLL_SECRET_KEY is missing in server/.env.
          </Alert>
        )}
        {p.hasBankAccount && (
          <Checkbox
            label="Remove the saved account number"
            checked={f.v.removeAccount}
            onChange={flag('removeAccount')}
          />
        )}
      </div>
    </Dialog>
  );
}
