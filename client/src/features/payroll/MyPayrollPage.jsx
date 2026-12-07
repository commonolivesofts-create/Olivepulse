import { useCallback, useState } from 'react';
import { Link, useParams } from 'react-router';
import { Download, FileText, ReceiptText } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { BackLink } from '../../components/ui/BackLink.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { StatGrid } from '../../components/ui/StatGrid.jsx';
import { Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDate, formatMoney } from '../../utils/format.js';
import { downloadMyPayslip, fetchMyPayroll, fetchMyPayrollMonth } from './payrollApi.js';
import { LINE_GROUPS, PAYMENT, monthLabel } from './payrollLabels.js';
import { AskPayrollButton, MyQueriesPanel } from './PayrollQueryParts.jsx';

const DEDUCTION_TYPES = {
  LOP: 'Loss of pay (absence, unpaid leave)',
  ATTENDANCE_PENALTY: 'Late / early / short hours',
  STATUTORY: 'Statutory (PF, ESIC, professional tax …)',
  PENALTY: 'Penalties',
  ADJUSTMENT: 'Other deductions (e.g. TDS, recovery)',
  LOAN: 'Loan and advance instalments',
  STRUCTURE: 'Fixed deductions of the salary structure',
};

function DownloadButton({ payslipId, label = 'Payslip (PDF)' }) {
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <Button
        variant="secondary"
        icon={Download}
        loading={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            await downloadMyPayslip(payslipId);
          } catch (err) {
            setError(err.message);
          }
          setBusy(false);
        }}
      >
        {label}
      </Button>
      {error && <span className="text-small text-danger-text">{error}</span>}
    </>
  );
}

/** /hrms/my-payroll — my published payroll months and payslips (rows 136, 138). Drafts are never shown. */
export function MyPayrollPage() {
  useDocumentTitle('My payroll');
  const load = useCallback((signal) => fetchMyPayroll(signal), []);
  const { data: months, error, loading } = useApiData(load);
  return (
    <>
      <PageHeader
        eyebrow="HRMS · Payroll"
        title="My payroll"
        description="Your salary per month, what was deducted and why, and your payslips. A month appears here once its payslip is published."
      />
      {error && <Alert tone="error">{error.message}</Alert>}
      <Panel title="Months" icon={FileText} bodyClassName="">
        {loading && !months && <Spinner className="p-4" />}
        {months?.length === 0 && (
          <EmptyState icon={FileText} title="No payslips yet">
            Your payslip appears here once payroll has published it.
          </EmptyState>
        )}
        {months?.length > 0 && (
          <Table stack>
            <TableHead>
              <Th>Month</Th>
              <Th className="text-right">Gross</Th>
              <Th className="text-right">Deductions</Th>
              <Th className="text-right">Net pay</Th>
              <Th>Payment</Th>
              <Th>Payslip</Th>
            </TableHead>
            <TableBody>
              {months.map((m) => (
                <Tr key={m.id}>
                  <Td>
                    <Link to={`/hrms/my-payroll/${m.id}`} className="font-medium text-ink hover:text-primary">
                      {monthLabel(m.periodMonth)}
                    </Link>
                    <span className="block text-caption text-ink-muted">{m.entity.name}</span>
                  </Td>
                  <Td className="text-right font-mono tabular-nums">{formatMoney(m.gross)}</Td>
                  <Td className="text-right font-mono tabular-nums">{formatMoney(m.totalDeductions)}</Td>
                  <Td className="text-right font-mono font-semibold tabular-nums">{formatMoney(m.netPay)}</Td>
                  <Td>
                    <Badge tone={PAYMENT[m.payment.status].tone}>{PAYMENT[m.payment.status].label}</Badge>
                    {m.payment.paidOn && (
                      <span className="block text-caption text-ink-muted">{formatDate(m.payment.paidOn)}</span>
                    )}
                  </Td>
                  <Td>
                    <DownloadButton payslipId={m.payslip.id} label="PDF" />
                  </Td>
                </Tr>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
      <div className="mt-4">
        <MyQueriesPanel />
      </div>
    </>
  );
}

function basisText(line) {
  const b = line.basis;
  if (!b) return null;
  if (b.days) return b.days.map((d) => `${formatDate(d.date)}${d.units !== 1 ? ` (${d.units} day)` : ''}`).join(', ');
  if (b.occurrences) return b.occurrences.map((o) => `${formatDate(o.date)} ${o.minutes} min`).join(', ');
  if (b.base != null) return `${b.rate}% of ${formatMoney(b.base)}`;
  if (b.date) return `${formatDate(b.date)} · ${b.reason}`;
  if (b.explanation) return b.explanation;
  if (b.balanceAfter != null) return `Balance after this month ${formatMoney(b.balanceAfter)}`;
  return null;
}

/** /hrms/my-payroll/:id — one month: earnings, every deduction with its dates and reason (rows 136, 137). */
export function MyPayrollMonthPage() {
  const { id } = useParams();
  const load = useCallback((signal) => fetchMyPayrollMonth(id, signal), [id]);
  const { data, error, loading } = useApiData(load);
  useDocumentTitle(data ? `My payroll · ${monthLabel(data.periodMonth)}` : 'My payroll');
  return (
    <>
      <BackLink to="/hrms/my-payroll">My payroll</BackLink>
      {error && <Alert tone="error">{error.message}</Alert>}
      {loading && !data && <Spinner className="p-4" />}
      {data && (
        <>
          <PageHeader
            eyebrow={`HRMS · Payroll · ${data.entity.name}`}
            title={monthLabel(data.periodMonth)}
            description={`${formatDate(data.fromDate)} – ${formatDate(data.toDate)}`}
            actions={
              <>
                <AskPayrollButton month={{ id: Number(id), periodMonth: data.periodMonth, lines: data.lines }} />
                <DownloadButton payslipId={data.payslip.id} />
              </>
            }
          />
          <div className="op-page">
            <StatGrid
              columns={4}
              items={[
                { label: 'Days paid', value: `${data.payableDays} / ${data.periodDays}` },
                { label: 'Gross', value: formatMoney(data.gross) },
                { label: 'Deductions', value: formatMoney(data.totalDeductions) },
                { label: 'Net pay', value: formatMoney(data.netPay) },
              ]}
            />
            {data.deductionsByType.length > 0 && (
              <Panel title="Deductions by type" icon={ReceiptText} bodyClassName="">
                <Table stack>
                  <TableHead>
                    <Th>Type</Th>
                    <Th className="text-right">Amount</Th>
                  </TableHead>
                  <TableBody>
                    {data.deductionsByType.map((d) => (
                      <Tr key={d.type}>
                        <Td className="text-ink">{DEDUCTION_TYPES[d.type] ?? d.type}</Td>
                        <Td className="text-right font-mono tabular-nums">{formatMoney(d.amount)}</Td>
                      </Tr>
                    ))}
                  </TableBody>
                </Table>
              </Panel>
            )}
            {LINE_GROUPS.map((group) => {
              const lines = data.lines.filter((l) => l.lineType === group.value);
              if (!lines.length) return null;
              return (
                <Panel key={group.value} title={group.label} icon={ReceiptText} bodyClassName="">
                  <Table stack>
                    <TableHead>
                      <Th>Item</Th>
                      <Th>Why</Th>
                      <Th className="text-right">Amount</Th>
                    </TableHead>
                    <TableBody>
                      {lines.map((l) => (
                        <Tr key={l.id}>
                          <Td className="text-ink">{l.label}</Td>
                          <Td className="text-small text-ink-muted">{basisText(l) ?? '—'}</Td>
                          <Td className="text-right font-mono tabular-nums">{formatMoney(l.amount)}</Td>
                        </Tr>
                      ))}
                    </TableBody>
                  </Table>
                </Panel>
              );
            })}
            <p className="text-small text-ink-muted">
              {PAYMENT[data.payment.status].label}
              {data.payment.paidOn ? ` on ${formatDate(data.payment.paidOn)}` : ''}. Questions? Use Ask payroll above.
            </p>
          </div>
        </>
      )}
    </>
  );
}
