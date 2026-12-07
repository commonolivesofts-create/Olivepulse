import { useCallback, useState } from 'react';
import { Banknote, Download, FileText, Send, Undo2 } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Checkbox } from '../../components/ui/Checkbox.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { FormGrid } from '../../components/ui/FormGrid.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { SelectField } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { CodeChip, Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { TextAreaField } from '../../components/ui/TextAreaField.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { formatDate, formatDateTime, formatMoney } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import { downloadPayslip, fetchRunPayslips, publishPayslips, setPayments, withdrawPayslip } from './payrollApi.js';
import { PAYMENT } from './payrollLabels.js';

/** Payslips and payment status of an approved or locked payroll month (rows 163–165). */
export function PayslipsPanel({ runId }) {
  const { hasPermission } = useAuth();
  const canPublish = hasPermission('payslips.publish');
  const canPay = hasPermission('payroll_payments.manage');
  const load = useCallback((signal) => fetchRunPayslips(runId, signal), [runId]);
  const { data, error, loading, reload } = useApiData(load);
  const [selected, setSelected] = useState([]);
  const [dialog, setDialog] = useState(null);
  const [flash, setFlash] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [busy, setBusy] = useState(false);

  const act = async (call) => {
    setBusy(true);
    setActionError(null);
    try {
      setFlash((await call()).message);
      reload();
    } catch (err) {
      setActionError(err.message);
    }
    setBusy(false);
  };
  const downloadOne = async (payslipId) => {
    setActionError(null);
    try {
      await downloadPayslip(payslipId);
    } catch (err) {
      setActionError(err.message);
    }
  };
  const done = (message) => {
    setDialog(null);
    setSelected([]);
    setFlash(message);
    reload();
  };
  const toggle = (id) => (checked) => setSelected((s) => (checked ? [...s, id] : s.filter((x) => x !== id)));
  const rows = data?.rows ?? [];
  const allSelected = rows.length > 0 && selected.length === rows.length;

  return (
    <Panel
      title="Payslips and payments"
      description="Publish payslips so people see them under My payroll. Salaries on hold are left out. Record payments once salary is paid."
      icon={FileText}
      bodyClassName=""
      actions={
        <>
          {canPay && selected.length > 0 && (
            <Button variant="secondary" icon={Banknote} onClick={() => setDialog({ kind: 'pay' })}>
              Payment status ({selected.length})
            </Button>
          )}
          {canPublish && (
            <Button icon={Send} loading={busy} onClick={() => act(() => publishPayslips(runId))}>
              Publish payslips
            </Button>
          )}
        </>
      }
    >
      {flash && (
        <Alert tone="success" className="m-3">
          {flash}
        </Alert>
      )}
      {(error || actionError) && (
        <Alert tone="error" className="m-3">
          {actionError ?? error.message}
        </Alert>
      )}
      {loading && !data && <Spinner className="p-4" />}
      {rows.length > 0 && (
        <Table stack>
          <TableHead>
            {canPay && (
              <Th>
                <Checkbox
                  label="Select everyone"
                  hideLabel
                  checked={allSelected}
                  onChange={(checked) => setSelected(checked ? rows.map((r) => r.employee.id) : [])}
                />
              </Th>
            )}
            <Th>Person</Th>
            <Th className="text-right">Net pay</Th>
            <Th>Payslip</Th>
            <Th>Payment</Th>
          </TableHead>
          <TableBody>
            {rows.map((r) => {
              const current = r.payslips.find((p) => p.status === 'PUBLISHED');
              const last = r.payslips[0];
              const pay = PAYMENT[r.payment.status];
              return (
                <Tr key={r.payrollEmployeeId}>
                  {canPay && (
                    <Td>
                      <Checkbox
                        label={`Select ${r.employee.displayName}`}
                        hideLabel
                        checked={selected.includes(r.employee.id)}
                        onChange={toggle(r.employee.id)}
                      />
                    </Td>
                  )}
                  <Td>
                    <span className="font-medium text-ink">{r.employee.displayName}</span>{' '}
                    <CodeChip>{r.employee.employeeCode}</CodeChip>
                  </Td>
                  <Td className="text-right font-mono tabular-nums">{formatMoney(r.netPay)}</Td>
                  <Td>
                    {current ? (
                      <div className="flex flex-wrap items-center gap-1">
                        <Badge tone="success">Published v{current.version}</Badge>
                        <Button
                          variant="ghost"
                          icon={Download}
                          iconOnly
                          label={`Download payslip of ${r.employee.displayName}`}
                          onClick={() => downloadOne(current.id)}
                        />
                        {canPublish && (
                          <Button
                            variant="ghost"
                            icon={Undo2}
                            iconOnly
                            label={`Withdraw payslip of ${r.employee.displayName}`}
                            onClick={() => setDialog({ kind: 'withdraw', payslip: current, row: r })}
                          />
                        )}
                      </div>
                    ) : r.onHold ? (
                      <Badge tone="danger">Salary on hold</Badge>
                    ) : last ? (
                      <span className="text-small text-ink-muted">
                        v{last.version} withdrawn {formatDateTime(last.withdrawnAt)}
                        {last.withdrawReason && <span className="block text-caption">{last.withdrawReason}</span>}
                      </span>
                    ) : (
                      <span className="text-small text-ink-muted">Not published</span>
                    )}
                  </Td>
                  <Td>
                    <Badge tone={pay.tone}>{pay.label}</Badge>
                    {r.payment.paidOn && (
                      <span className="block text-caption text-ink-muted">
                        {formatDate(r.payment.paidOn)}
                        {r.payment.reference ? ` · ${r.payment.reference}` : ''}
                      </span>
                    )}
                  </Td>
                </Tr>
              );
            })}
          </TableBody>
        </Table>
      )}
      {dialog?.kind === 'withdraw' && (
        <WithdrawDialog payslip={dialog.payslip} row={dialog.row} onClose={() => setDialog(null)} onDone={done} />
      )}
      {dialog?.kind === 'pay' && (
        <PaymentDialog runId={runId} employeeIds={selected} onClose={() => setDialog(null)} onDone={done} />
      )}
    </Panel>
  );
}

function WithdrawDialog({ payslip, row, onClose, onDone }) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      onDone((await withdrawPayslip(payslip.id, { reason })).message);
    } catch (err) {
      setError(err.fieldErrors?.reason ?? err.message);
      setSaving(false);
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Withdraw payslip v${payslip.version} of ${row.employee.displayName}`}
      description="The person no longer sees it. Publish again to issue a new version."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" icon={Undo2} onClick={save} loading={saving}>
            Withdraw
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {error && <Alert tone="error">{error}</Alert>}
        <TextAreaField label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
      </div>
    </Dialog>
  );
}

function PaymentDialog({ runId, employeeIds, onClose, onDone }) {
  const [v, setV] = useState({
    status: 'PAID',
    paidOn: new Date().toISOString().slice(0, 10),
    reference: '',
    remarks: '',
  });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const set = (field) => (e) => setV((p) => ({ ...p, [field]: e.target.value }));
  const save = async () => {
    setSaving(true);
    setErrors({});
    setFormError(null);
    try {
      const { message } = await setPayments(runId, {
        employeeIds,
        status: v.status,
        paidOn: v.status === 'PAID' ? v.paidOn : null,
        reference: v.reference || null,
        remarks: v.remarks || null,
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
      title={`Payment status for ${employeeIds.length} ${employeeIds.length === 1 ? 'person' : 'people'}`}
      description="Recording a payment never changes the calculated salary. Paid amount = the net pay."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button icon={Banknote} onClick={save} loading={saving}>
            Save
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {formError && <Alert tone="error">{formError}</Alert>}
        <FormGrid>
          <SelectField
            label="Status"
            value={v.status}
            onChange={set('status')}
            options={[
              { value: 'PAID', label: 'Paid' },
              { value: 'PENDING', label: 'Payment pending' },
              { value: 'ON_HOLD', label: 'On hold' },
            ]}
          />
          {v.status === 'PAID' && (
            <TextField label="Paid on" type="date" value={v.paidOn} onChange={set('paidOn')} error={errors.paidOn} />
          )}
          <TextField
            label="Reference (optional)"
            value={v.reference}
            onChange={set('reference')}
            error={errors.reference}
            maxLength={100}
            hint="e.g. the bank transfer batch number"
          />
        </FormGrid>
        <TextAreaField label="Remarks (optional)" value={v.remarks} onChange={set('remarks')} maxLength={500} />
      </div>
    </Dialog>
  );
}
