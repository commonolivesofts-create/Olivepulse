import { useCallback } from 'react';
import { useParams } from 'react-router';
import { ReceiptText } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { BackLink } from '../../components/ui/BackLink.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { StatGrid } from '../../components/ui/StatGrid.jsx';
import { CodeChip, Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDate, formatMoney } from '../../utils/format.js';
import { fetchPayrollPerson } from './payrollApi.js';
import { LINE_GROUPS, monthLabel } from './payrollLabels.js';
import { ExceptionBadges } from './PayrollRunPage.jsx';

/** Where an amount comes from, in words (row 137: drill down to the rule and the dates). */
function basisText(line) {
  const b = line.basis;
  if (!b) return null;
  if (b.days)
    return `${b.days.map((d) => `${formatDate(d.date)}${d.units !== 1 ? ` (${d.units})` : ''}`).join(', ')} · daily rate ${formatMoney(b.dailyRate)}`;
  if (b.occurrences) return b.occurrences.map((o) => `${formatDate(o.date)} ${o.minutes} min`).join(', ');
  if (b.slab) return `${b.rule}: gross ${formatMoney(b.gross)} → slab ${formatMoney(b.slab.amount)}`;
  if (b.base != null)
    return `${b.rule}: ${b.rate}% of ${formatMoney(b.base)}${b.ceiling != null ? ` (at most ${formatMoney(b.ceiling)})` : ''}`;
  return null;
}

/** /hrms/payroll/runs/:id/employees/:employeeId — one person's calculated pay with the reason for every line. */
export function PayrollPersonPage() {
  const { id, employeeId } = useParams();
  const load = useCallback((signal) => fetchPayrollPerson(id, employeeId, signal), [id, employeeId]);
  const { data, error, loading } = useApiData(load);
  useDocumentTitle(data ? `Payroll · ${data.employee.displayName}` : 'Payroll');
  return (
    <>
      <BackLink to={`/hrms/payroll/runs/${id}`}>Payroll month</BackLink>
      {error && <Alert tone="error">{error.message}</Alert>}
      {loading && !data && <Spinner className="p-4" />}
      {data && (
        <>
          <PageHeader
            eyebrow={`HRMS · Payroll · ${monthLabel(data.run.periodMonth)}`}
            title={data.employee.displayName}
            description={`Daily rate ${formatMoney(data.snapshot.dailyRate)} (monthly ÷ ${data.snapshot.divisor} days)${
              data.run.status === 'DRAFT' ? ' · draft: may still change' : ''
            }`}
          />
          <div className="op-page">
            {data.exceptions.length > 0 && <ExceptionBadges exceptions={data.exceptions} />}
            <StatGrid
              columns={4}
              items={[
                { label: 'Payable days', value: `${data.payableDays} / ${data.periodDays}` },
                { label: 'Gross', value: formatMoney(data.gross) },
                { label: 'Deductions', value: formatMoney(data.totalDeductions) },
                { label: 'Net pay', value: formatMoney(data.netPay) },
              ]}
            />
            {LINE_GROUPS.map((group) => {
              const lines = data.lines.filter((l) => l.lineType === group.value);
              if (!lines.length) return null;
              return (
                <Panel key={group.value} title={group.label} icon={ReceiptText} bodyClassName="">
                  <Table stack>
                    <TableHead>
                      <Th>Item</Th>
                      <Th>Based on</Th>
                      <Th className="text-right">Amount</Th>
                    </TableHead>
                    <TableBody>
                      {lines.map((l) => (
                        <Tr key={l.id}>
                          <Td>
                            <span className="text-ink">{l.label}</span> {l.code && <CodeChip>{l.code}</CodeChip>}
                          </Td>
                          <Td className="text-small text-ink-muted">{basisText(l) ?? '—'}</Td>
                          <Td className="text-right font-mono tabular-nums">{formatMoney(l.amount)}</Td>
                        </Tr>
                      ))}
                    </TableBody>
                  </Table>
                </Panel>
              );
            })}
            {data.snapshot.rounding !== 0 && (
              <p className="text-small text-ink-muted">Net pay rounded by {formatMoney(data.snapshot.rounding)}.</p>
            )}
          </div>
        </>
      )}
    </>
  );
}
