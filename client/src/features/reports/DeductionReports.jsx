import { Fragment, useState } from 'react';
import { CalendarX, ChevronDown, ChevronUp, Clock, Search, Wallet } from '../../components/ui/symbols.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { KpiCard, KpiGrid } from '../../components/ui/KpiCard.jsx';
import { Pagination } from '../../components/ui/Pagination.jsx';
import {
  CodeChip,
  SortTh,
  Table,
  TableBody,
  TableGroupRow,
  TableHead,
  Td,
  Th,
  Tr,
} from '../../components/ui/Table.jsx';
import { formatMoney } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import { AdminReportFilters, OwnReportFilters, ReportFiles, Shell, SortControl } from './AttendanceReports.jsx';
import { days, useAdminReport, useOwnReport } from './reportData.js';

/**
 * Deduction report (enhancement stage 2): absent days, missed minutes and the absence / time deductions per person and
 * month, with a drill-down showing each amount's reason and calculation. Amounts come from payroll (Final) or the same
 * payroll calculation run without saving (Estimate). The employee dashboard card links here with the same filters.
 */

const BASIS = {
  FINAL: { label: 'Final', tone: 'success' },
  ESTIMATE: { label: 'Estimate', tone: 'warning' },
  NO_SETUP: { label: 'No payroll setup', tone: 'neutral' },
};

function DeductionTotals({ total }) {
  return (
    <KpiGrid className="mb-4">
      <KpiCard label="Total deduction" value={total.totalDeduction} format={formatMoney} icon={Wallet} tone="danger" />
      <KpiCard label="Absence deduction" value={total.absenceDeduction} format={formatMoney} icon={CalendarX} />
      <KpiCard label="Time deduction" value={total.timeDeduction} format={formatMoney} icon={Clock} />
      <KpiCard label="Absent days" value={total.absentDays} format={days} icon={CalendarX} tone="warning" />
    </KpiGrid>
  );
}

function DeductionNotes({ hasEstimates }) {
  return (
    <p className="mb-3 text-small text-ink-muted">
      Amounts come from payroll. <strong>Final</strong> = the month&apos;s approved or locked payroll.{' '}
      {hasEstimates && (
        <>
          <strong>Estimate</strong> = the same payroll calculation for a month that is not approved yet; it can still
          change.{' '}
        </>
      )}
      Approved paid leave is never deducted. Open a row to see how each amount was worked out.
    </p>
  );
}

/** The reason and calculation basis of one person-month. */
function Breakdown({ row, colSpan }) {
  return (
    <tr className="bg-surface-alt/40">
      <td colSpan={colSpan} className="px-3 py-2 text-small">
        {row.items.length === 0 && row.notes.length === 0 && <p className="text-ink-muted">No deduction.</p>}
        {row.items.map((i) => (
          <div key={`${i.kind}-${i.label}`} className="mb-2">
            <p className="font-medium text-ink">
              {i.label}: <span className="font-mono tabular-nums">{formatMoney(i.amount)}</span>
            </p>
            <p className="text-ink-muted">{i.calculation}</p>
            {i.dates.length > 0 && <p className="text-ink-muted">Dates: {i.dates.join(', ')}</p>}
          </div>
        ))}
        {row.notes.map((n) => (
          <p key={n} className="text-warning-text">
            {n}
          </p>
        ))}
      </td>
    </tr>
  );
}

function MoneyCells({ t, bold = false }) {
  const cls = `font-mono tabular-nums ${bold ? 'font-semibold' : ''}`;
  return (
    <>
      <Td className={cls}>{days(t.absentDays)}</Td>
      <Td className={cls}>{t.missedMinutes}</Td>
      <Td className={cls}>{formatMoney(t.absenceDeduction)}</Td>
      <Td className={cls}>{formatMoney(t.timeDeduction)}</Td>
      <Td className="font-mono font-semibold tabular-nums">{formatMoney(t.totalDeduction)}</Td>
    </>
  );
}

const toggled = (set, key) => {
  const next = new Set(set);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  return next;
};

function DeductionTable({ groups, grandTotal, showEmployee, sort, onSort }) {
  const [closed, setClosed] = useState(() => new Set());
  const [open, setOpen] = useState(() => new Set());
  const cols = showEmployee ? 11 : 10;
  const totalRow = (label, t) => (
    <Tr>
      <Td />
      <Td className="font-semibold">{label}</Td>
      {Array.from({ length: cols - 9 }, (_, i) => (
        <Td key={i} />
      ))}
      <MoneyCells t={t} bold />
      <Td />
      <Td />
    </Tr>
  );
  return (
    <Table maxHeight="max-h-[70vh]">
      <TableHead>
        <Th>Sr</Th>
        {showEmployee &&
          (onSort ? (
            <SortTh column="name" sort={sort.sort} order={sort.order} onSort={onSort}>
              Employee
            </SortTh>
          ) : (
            <Th>Employee</Th>
          ))}
        <Th>Month</Th>
        <Th>Year</Th>
        <Th>Absent days</Th>
        <Th>Missed minutes</Th>
        <Th>Absence deduction</Th>
        <Th>Time deduction</Th>
        <Th>Total deduction</Th>
        <Th>Basis</Th>
        <Th label="Details">
          <span className="sr-only">Details</span>
        </Th>
      </TableHead>
      <TableBody>
        {groups.map((g) => (
          <Fragment key={g.key}>
            <TableGroupRow colSpan={cols}>
              <button
                type="button"
                className="w-full text-left"
                aria-expanded={!closed.has(g.key)}
                onClick={() => setClosed((s) => toggled(s, g.key))}
              >
                {closed.has(g.key) ? '▸' : '▾'} {g.label}
              </button>
            </TableGroupRow>
            {!closed.has(g.key) &&
              g.rows.map((r) => {
                const key = `${r.employeeId}-${r.month}`;
                const basis = BASIS[r.basis] ?? BASIS.NO_SETUP;
                return (
                  <Fragment key={key}>
                    <Tr>
                      <Td className="font-mono tabular-nums">{r.sr}</Td>
                      {showEmployee && (
                        <Td>
                          {r.name} <CodeChip>{r.employeeCode}</CodeChip>
                        </Td>
                      )}
                      <Td>{r.monthName}</Td>
                      <Td className="font-mono tabular-nums">{r.year}</Td>
                      <MoneyCells t={r} />
                      <Td>
                        <Badge tone={basis.tone}>{basis.label}</Badge>
                      </Td>
                      <Td>
                        <Button
                          variant="ghost"
                          icon={open.has(key) ? ChevronUp : ChevronDown}
                          aria-expanded={open.has(key)}
                          onClick={() => setOpen((s) => toggled(s, key))}
                        >
                          Details
                        </Button>
                      </Td>
                    </Tr>
                    {open.has(key) && <Breakdown row={r} colSpan={cols} />}
                  </Fragment>
                );
              })}
            {totalRow('Subtotal', g.subtotal)}
          </Fragment>
        ))}
        {grandTotal && totalRow('Grand total', grandTotal)}
      </TableBody>
    </Table>
  );
}

export function AdminDeductionReport({ entities }) {
  const { hasPermission } = useAuth();
  const path = '/attendance/reports/deductions';
  const r = useAdminReport(path);
  const data = r.applied ? r.data : null;
  return (
    <>
      <AdminReportFilters entities={entities} onGenerate={r.generate} onReset={r.reset}>
        {data && hasPermission('payroll_runs.export') && <ReportFiles path={path} query={r.fileQuery} />}
      </AdminReportFilters>
      {!r.applied && <EmptyState icon={Search} title="Choose an entity and select Generate" />}
      {r.applied && (
        <Shell error={r.error} loading={r.loading} data={data} empty={data?.groups.length === 0}>
          {data && (
            <div className="p-3">
              <DeductionTotals total={data.grandTotal} />
              <DeductionNotes hasEstimates={data.hasEstimates} />
              <SortControl sort={r.sort} onSort={r.onSort} />
              <DeductionTable
                groups={data.groups}
                grandTotal={data.grandTotal}
                showEmployee={data.groupBy === 'month'}
                sort={r.sort}
                onSort={r.onSort}
              />
              {r.meta && (
                <Pagination page={r.page} limit={r.meta.pageSize} total={r.meta.total} onPageChange={r.setPage} />
              )}
            </div>
          )}
        </Shell>
      )}
    </>
  );
}

/** Employee: own deductions; `initial` comes from the dashboard card's "View details" link. */
export function OwnDeductionReport({ initial }) {
  const path = '/me/deduction-reports';
  const r = useOwnReport(path, initial);
  return (
    <>
      <OwnReportFilters onGenerate={r.generate} onReset={r.reset} initial={initial}>
        {r.data && <ReportFiles path={path} query={r.query} />}
      </OwnReportFilters>
      <Shell error={r.error} loading={r.loading} data={r.data} empty={r.data?.sections.length === 0}>
        {r.data && (
          <div className="p-3">
            <DeductionTotals total={r.data.total} />
            <DeductionNotes hasEstimates={r.data.hasEstimates} />
            {r.data.sections.map((s) => (
              <section key={s.entity.id} className="mb-4">
                {r.data.sections.length > 1 && (
                  <h2 className="mb-2 font-heading text-heading text-ink">{s.entity.name}</h2>
                )}
                <DeductionTable groups={s.groups} grandTotal={s.grandTotal} showEmployee={false} />
              </section>
            ))}
          </div>
        )}
      </Shell>
    </>
  );
}
