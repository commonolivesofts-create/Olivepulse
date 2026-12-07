import { useCallback, useState } from 'react';
import { Download, FileSpreadsheet, Landmark, Scale, X } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { StatGrid } from '../../components/ui/StatGrid.jsx';
import { CodeChip, Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { formatDate, formatDateTime, formatMoney } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import {
  cancelBankExport,
  createBankExport,
  downloadBankExport,
  fetchReconciliation,
  listBankExports,
} from './payrollApi.js';
import { RECONCILE } from './payrollLabels.js';

/** Bank payment file of a locked payroll (row 166, decision 5). The file is made again on each download. */
export function BankExportPanel({ runId }) {
  const { hasPermission } = useAuth();
  const load = useCallback((signal) => listBankExports(runId, signal), [runId]);
  const { data: rows, error, reload } = useApiData(load);
  const [flash, setFlash] = useState(null);
  const [skipped, setSkipped] = useState([]);
  const [actionError, setActionError] = useState(null);
  const [busy, setBusy] = useState(null);
  if (!hasPermission('payroll_payments.export_bank')) return null;
  const run = async (key, call) => {
    setBusy(key);
    setActionError(null);
    try {
      const result = await call();
      if (result?.message) setFlash(result.message);
      if (result?.data?.skipped) setSkipped(result.data.skipped);
      reload();
    } catch (err) {
      setActionError(err.message);
    }
    setBusy(null);
  };
  return (
    <Panel
      title="Bank payment file"
      description="One row per person to pay: account holder, account number, IFSC, amount and reference. Not stored on the server — it is made again from the locked payroll on each download."
      icon={Landmark}
      bodyClassName=""
      actions={
        <>
          <Button
            variant="secondary"
            icon={FileSpreadsheet}
            loading={busy === 'XLSX'}
            onClick={() => run('XLSX', () => createBankExport(runId, { format: 'XLSX' }))}
          >
            New Excel file
          </Button>
          <Button
            variant="secondary"
            icon={FileSpreadsheet}
            loading={busy === 'CSV'}
            onClick={() => run('CSV', () => createBankExport(runId, { format: 'CSV' }))}
          >
            New CSV file
          </Button>
        </>
      }
    >
      {flash && (
        <Alert tone="success" className="m-3">
          {flash}
        </Alert>
      )}
      {skipped.length > 0 && (
        <Alert tone="warning" className="m-3">
          Not in the file:
          <ul className="mt-1 list-disc pl-5">
            {skipped.map((s) => (
              <li key={s.employee.id}>
                {s.employee.displayName} ({s.employee.employeeCode}): {s.reason}
              </li>
            ))}
          </ul>
        </Alert>
      )}
      {(error || actionError) && (
        <Alert tone="error" className="m-3">
          {actionError ?? error.message}
        </Alert>
      )}
      {rows?.length === 0 && <EmptyState icon={Landmark} title="No bank file made yet" />}
      {rows?.length > 0 && (
        <Table stack>
          <TableHead>
            <Th>Made</Th>
            <Th>Format</Th>
            <Th className="text-right">People</Th>
            <Th className="text-right">Total</Th>
            <Th>Status</Th>
            <Th>Actions</Th>
          </TableHead>
          <TableBody>
            {rows.map((x) => (
              <Tr key={x.id}>
                <Td className="text-ink-muted">
                  {formatDateTime(x.createdAt)}
                  <span className="block text-caption">{x.createdBy?.displayName}</span>
                </Td>
                <Td className="font-mono">{x.format}</Td>
                <Td className="text-right font-mono tabular-nums">{x.employeeCount}</Td>
                <Td className="text-right font-mono tabular-nums">{formatMoney(x.totalAmount)}</Td>
                <Td>
                  <Badge tone={x.status === 'GENERATED' ? 'success' : 'neutral'}>
                    {x.status === 'GENERATED' ? 'Ready' : 'Cancelled'}
                  </Badge>
                </Td>
                <Td>
                  {x.status === 'GENERATED' && (
                    <div className="flex gap-1">
                      <Button
                        variant="ghost"
                        icon={Download}
                        iconOnly
                        label="Download"
                        onClick={() => run(`d${x.id}`, () => downloadBankExport(x.id))}
                      />
                      <Button
                        variant="ghost"
                        icon={X}
                        iconOnly
                        label="Cancel"
                        onClick={() => run(`c${x.id}`, () => cancelBankExport(x.id))}
                      />
                    </div>
                  )}
                </Td>
              </Tr>
            ))}
          </TableBody>
        </Table>
      )}
    </Panel>
  );
}

/** Approved net pay against recorded payments (row 167); differences and unpaid people first. */
export function ReconciliationPanel({ runId }) {
  const load = useCallback((signal) => fetchReconciliation(runId, signal), [runId]);
  const { data, error, loading } = useApiData(load);
  return (
    <Panel
      title="Payment reconciliation"
      description="What the payroll says against what was recorded as paid. Correct a payment or give its reason under Payment status."
      icon={Scale}
      bodyClassName=""
    >
      {error && (
        <Alert tone="error" className="m-3">
          {error.message}
        </Alert>
      )}
      {loading && !data && <Spinner className="p-4" />}
      {data && (
        <div className="flex flex-col gap-3 p-3">
          <StatGrid
            columns={4}
            items={[
              { label: 'Payable', value: formatMoney(data.totals.payable) },
              { label: 'Paid', value: formatMoney(data.totals.paid) },
              { label: 'Difference', value: formatMoney(data.totals.difference) },
              { label: 'To follow up', value: data.totals.flagged, tone: 'warning' },
            ]}
          />
          <Table stack>
            <TableHead>
              <Th>Person</Th>
              <Th className="text-right">Payable</Th>
              <Th className="text-right">Paid</Th>
              <Th className="text-right">Difference</Th>
              <Th>Result</Th>
              <Th>Reason</Th>
            </TableHead>
            <TableBody>
              {data.rows.map((r) => (
                <Tr key={r.employee.id}>
                  <Td>
                    <span className="font-medium text-ink">{r.employee.displayName}</span>{' '}
                    <CodeChip>{r.employee.employeeCode}</CodeChip>
                  </Td>
                  <Td className="text-right font-mono tabular-nums">{formatMoney(r.payable)}</Td>
                  <Td className="text-right font-mono tabular-nums">
                    {formatMoney(r.paid)}
                    {r.paidOn && <span className="block text-caption text-ink-muted">{formatDate(r.paidOn)}</span>}
                  </Td>
                  <Td className="text-right font-mono tabular-nums">{formatMoney(r.difference)}</Td>
                  <Td>
                    <Badge tone={RECONCILE[r.result].tone}>{RECONCILE[r.result].label}</Badge>
                  </Td>
                  <Td className="text-ink-muted">{r.reason ?? '—'}</Td>
                </Tr>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </Panel>
  );
}
