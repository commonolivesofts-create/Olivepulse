import { Fragment, useCallback, useState } from 'react';
import {
  CalendarCheck,
  CalendarX,
  Clock,
  Download,
  FileText,
  Printer,
  RotateCcw,
  Search,
} from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { FilterBar } from '../../components/ui/FilterBar.jsx';
import { KpiCard, KpiGrid } from '../../components/ui/KpiCard.jsx';
import { Pagination } from '../../components/ui/Pagination.jsx';
import { SearchSelect } from '../../components/ui/SearchSelect.jsx';
import { Segmented } from '../../components/ui/Segmented.jsx';
import { FilterSelect } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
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
import { useApiData } from '../../hooks/useApiData.js';
import { apiRequest, apiUrl, downloadFile } from '../../services/apiClient.js';
import { formatDate, formatMoney } from '../../utils/format.js';
import { ATTENDANCE_STATUS } from '../hrms/hrmsLabels.js';
import {
  MONTH_OPTIONS,
  YEAR_OPTIONS,
  adminDefaults,
  days,
  ownDefaults,
  q,
  useAdminReport,
  useOwnReport,
} from './reportData.js';

/**
 * Attendance summary and detailed daily reports (enhancement stage 1). The admin view needs one entity before it can
 * generate; the employee view has no entity or employee filter (the server uses the signed-in person). Paging,
 * sorting, subtotals and grand totals all come from the server, so the screen and the files always agree.
 */

/* ---------------- Filters ---------------- */

/** Entity → Year → Month → Employee → Group by → Generate / Reset. Changing the entity clears the employee. */
export function AdminReportFilters({ entities, onGenerate, onReset, children }) {
  const [draft, setDraft] = useState(adminDefaults);
  const set = (changes) => setDraft((d) => ({ ...d, ...changes }));
  const loadEmployees = useCallback(
    (signal) =>
      draft.entityId
        ? apiRequest(`/attendance/reports/employees?${q({ entityId: draft.entityId, year: draft.year })}`, { signal })
        : Promise.resolve({ data: [] }),
    [draft.entityId, draft.year],
  );
  const { data: people, loading: peopleLoading } = useApiData(loadEmployees);
  return (
    <FilterBar extra={children}>
      <FilterSelect
        label="Entity"
        value={draft.entityId}
        onChange={(entityId) => set({ entityId, employeeId: '' })}
        options={[
          { value: '', label: 'Choose entity' },
          ...entities.map((e) => ({ value: String(e.id), label: e.name })),
        ]}
      />
      <FilterSelect
        label="Year"
        value={draft.year}
        onChange={(year) => set({ year, employeeId: '' })}
        options={YEAR_OPTIONS}
      />
      <FilterSelect label="Month" value={draft.month} onChange={(month) => set({ month })} options={MONTH_OPTIONS} />
      <div className="col-span-2 sm:min-w-64">
        <SearchSelect
          label="Employee"
          value={draft.employeeId}
          onChange={(employeeId) => set({ employeeId })}
          disabled={!draft.entityId || peopleLoading}
          placeholder={draft.entityId ? 'All employees' : 'Choose an entity first'}
          groups={[
            {
              options: [
                { value: '', label: 'All employees' },
                ...(people ?? []).map((p) => ({ value: String(p.id), label: p.name, description: p.employeeCode })),
              ],
            },
          ]}
        />
      </div>
      <Segmented
        label="Group by"
        value={draft.groupBy}
        onChange={(groupBy) => set({ groupBy })}
        options={[
          { value: 'employee', label: 'Employee' },
          { value: 'month', label: 'Month' },
        ]}
      />
      <Button icon={Search} disabled={!draft.entityId} onClick={() => onGenerate({ ...draft })}>
        Generate
      </Button>
      <Button
        variant="secondary"
        icon={RotateCcw}
        onClick={() => {
          setDraft(adminDefaults());
          onReset();
        }}
      >
        Reset
      </Button>
    </FilterBar>
  );
}

/** Employee panel: Year → Month → Generate / Reset only. */
export function OwnReportFilters({ onGenerate, onReset, initial, children }) {
  const [draft, setDraft] = useState(() => initial ?? ownDefaults());
  return (
    <FilterBar extra={children}>
      <FilterSelect
        label="Year"
        value={draft.year}
        onChange={(year) => setDraft((d) => ({ ...d, year }))}
        options={YEAR_OPTIONS}
      />
      <FilterSelect
        label="Month"
        value={draft.month}
        onChange={(month) => setDraft((d) => ({ ...d, month }))}
        options={MONTH_OPTIONS}
      />
      <Button icon={Search} onClick={() => onGenerate({ ...draft })}>
        Generate
      </Button>
      <Button
        variant="secondary"
        icon={RotateCcw}
        onClick={() => {
          setDraft(ownDefaults());
          onReset();
        }}
      >
        Reset
      </Button>
    </FilterBar>
  );
}

/* ---------------- Export and print ---------------- */

export function ReportFiles({ path, query }) {
  const [error, setError] = useState(null);
  const run = async (action) => {
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err.message);
    }
  };
  // Print the PDF of the whole filtered selection (not just the page on screen).
  const print = async () => {
    const response = await fetch(apiUrl(`${path}?${query}&format=pdf`), { credentials: 'include' });
    if (!response.ok) throw new Error('The file could not be made.');
    const url = URL.createObjectURL(await response.blob());
    const win = window.open(url);
    if (!win) throw new Error('Allow pop-ups to print.');
    win.addEventListener('load', () => win.print());
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        variant="secondary"
        icon={Download}
        onClick={() => run(() => downloadFile(`${path}?${query}&format=xlsx`))}
      >
        Excel
      </Button>
      <Button
        variant="secondary"
        icon={FileText}
        onClick={() => run(() => downloadFile(`${path}?${query}&format=pdf`))}
      >
        PDF
      </Button>
      <Button variant="secondary" icon={Printer} onClick={() => run(print)}>
        Print
      </Button>
      {error && <Alert tone="error">{error}</Alert>}
    </div>
  );
}

/* ---------------- Shared parts ---------------- */

const SORTS = [
  { value: 'name|asc', label: 'Name A–Z' },
  { value: 'name|desc', label: 'Name Z–A' },
  { value: 'code|asc', label: 'Code A–Z' },
  { value: 'code|desc', label: 'Code Z–A' },
];

/** Employee order of an admin report (done on the server, so paging and files follow it). */
export function SortControl({ sort, onSort }) {
  return (
    <div className="mb-3 flex justify-end">
      <FilterSelect
        label="Sort employees"
        value={`${sort.sort}|${sort.order}`}
        onChange={(v) => onSort(...v.split('|'))}
        options={SORTS}
      />
    </div>
  );
}

function Totals({ total }) {
  return (
    <KpiGrid className="mb-4">
      <KpiCard label="Working days" value={total.workingDays} format={days} icon={CalendarCheck} />
      <KpiCard label="Present" value={total.present} format={days} icon={CalendarCheck} tone="success" />
      <KpiCard label="Absent" value={total.absent} format={days} icon={CalendarX} tone="danger" />
      <KpiCard label="Missed minutes" value={total.missedMinutes} icon={Clock} tone="warning" />
    </KpiGrid>
  );
}

function Notes({ report }) {
  return (
    <>
      <p className="mb-3 text-small text-ink-muted">
        Counted up to {formatDate(report.countedTo)}. A working day with no attendance result counts as absent; weekly
        offs and holidays are not working days, and approved leave is never absence. &quot;To review&quot; = missing
        punch or waiting for review.
      </p>
      {report.noShiftDays > 0 && (
        <Alert tone="warning" className="mb-3">
          {report.noShiftDays} day(s) have no shift set up, so weekly offs are not known and they were treated as
          working days. Set up shifts to make the report exact.
        </Alert>
      )}
    </>
  );
}

export function Shell({ error, loading, data, empty, children }) {
  if (error) return <Alert tone="error">{error.message}</Alert>;
  if (loading && !data) return <Spinner />;
  if (data && empty) return <EmptyState icon={FileText} title="No attendance for this selection" />;
  return children;
}

const status = (code) => {
  const s = ATTENDANCE_STATUS[code] ?? { label: code, tone: 'neutral' };
  return <Badge tone={s.tone}>{s.label}</Badge>;
};

function SummaryCells({ r, withEmployee }) {
  return (
    <>
      <Td className="font-mono tabular-nums">{r.sr}</Td>
      {withEmployee && (
        <Td>
          {r.name} <CodeChip>{r.employeeCode}</CodeChip>
        </Td>
      )}
      <Td>{r.monthName}</Td>
      <Td className="font-mono tabular-nums">{r.year}</Td>
      <Td className="font-mono tabular-nums">{days(r.workingDays)}</Td>
      <Td className="font-mono tabular-nums">{days(r.present)}</Td>
      <Td className="font-mono tabular-nums">{days(r.absent)}</Td>
      <Td className="font-mono tabular-nums">{days(r.leave)}</Td>
      <Td className="font-mono tabular-nums">{days(r.review)}</Td>
    </>
  );
}

function TotalCells({ label, t, span }) {
  return (
    <>
      <Td />
      <Td className="font-semibold">{label}</Td>
      {Array.from({ length: span }, (_, i) => (
        <Td key={i} />
      ))}
      <Td className="font-mono font-semibold tabular-nums">{days(t.workingDays)}</Td>
      <Td className="font-mono font-semibold tabular-nums">{days(t.present)}</Td>
      <Td className="font-mono font-semibold tabular-nums">{days(t.absent)}</Td>
      <Td className="font-mono font-semibold tabular-nums">{days(t.leave)}</Td>
      <Td className="font-mono font-semibold tabular-nums">{days(t.review)}</Td>
    </>
  );
}

/** Groups with expand / collapse, subtotals and the grand total. */
function SummaryTable({ groups, grandTotal, showEmployee, sort, onSort }) {
  const [closed, setClosed] = useState(() => new Set());
  const toggle = (key) =>
    setClosed((s) => {
      const next = new Set(s);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const cols = showEmployee ? 9 : 8;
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
        <Th>Working days</Th>
        <Th>Present</Th>
        <Th>Absent</Th>
        <Th>Leave</Th>
        <Th>To review</Th>
      </TableHead>
      <TableBody>
        {groups.map((g) => (
          <Fragment key={g.key}>
            <TableGroupRow colSpan={cols}>
              <button
                type="button"
                className="w-full text-left"
                aria-expanded={!closed.has(g.key)}
                onClick={() => toggle(g.key)}
              >
                {closed.has(g.key) ? '▸' : '▾'} {g.label}
              </button>
            </TableGroupRow>
            {!closed.has(g.key) &&
              g.rows.map((r) => (
                <Tr key={`${r.employeeId}-${r.month}`}>
                  <SummaryCells r={r} withEmployee={showEmployee} />
                </Tr>
              ))}
            <Tr>
              <TotalCells label="Subtotal" t={g.subtotal} span={cols - 7} />
            </Tr>
          </Fragment>
        ))}
        {grandTotal && (
          <Tr>
            <TotalCells label="Grand total" t={grandTotal} span={cols - 7} />
          </Tr>
        )}
      </TableBody>
    </Table>
  );
}

function DayRows({ rows, showDeduction }) {
  return rows.map((r) => (
    <Tr key={r.date}>
      <Td className="font-mono tabular-nums">{r.sr}</Td>
      <Td className="whitespace-nowrap">{formatDate(r.date)}</Td>
      <Td>{status(r.statusCode)}</Td>
      <Td className="font-mono tabular-nums">{r.punchIn ?? '—'}</Td>
      <Td className="font-mono tabular-nums">{r.punchOut ?? '—'}</Td>
      <Td className="font-mono tabular-nums">{r.totalHours}</Td>
      <Td className="font-mono tabular-nums">{r.missedMinutes}</Td>
      {showDeduction && <Td className="font-mono tabular-nums">{r.deduction ? formatMoney(r.deduction) : '—'}</Td>}
    </Tr>
  ));
}

function DayFooter({ label, t, showDeduction }) {
  return (
    <Tr>
      <Td />
      <Td className="font-semibold">{label}</Td>
      <Td className="text-small">
        Working {days(t.workingDays)} · Present {days(t.present)} · Absent {days(t.absent)}
      </Td>
      <Td />
      <Td />
      <Td className="font-mono font-semibold tabular-nums">{t.workedHours}</Td>
      <Td className="font-mono font-semibold tabular-nums">{t.missedMinutes}</Td>
      {showDeduction && <Td className="font-mono font-semibold tabular-nums">{formatMoney(t.deduction)}</Td>}
    </Tr>
  );
}

/** One employee's days: month subgroups when the whole year is shown, then the employee footer. */
function DailyTable({ groups, grandTotal, showEmployeeHeader, showDeduction = false }) {
  const cols = showDeduction ? 8 : 7;
  return (
    <Table maxHeight="max-h-[70vh]">
      <TableHead>
        <Th>Sr</Th>
        <Th>Date</Th>
        <Th>Status</Th>
        <Th>Punch in</Th>
        <Th>Punch out</Th>
        <Th>Total hours</Th>
        <Th>Missed minutes</Th>
        {showDeduction && <Th>Deduction</Th>}
      </TableHead>
      <TableBody>
        {groups.map((g) => (
          <Fragment key={g.employee.id}>
            {showEmployeeHeader && (
              <TableGroupRow colSpan={cols}>
                {g.employee.name} <CodeChip>{g.employee.employeeCode}</CodeChip>
              </TableGroupRow>
            )}
            {g.months.map((m) => (
              <Fragment key={m.month}>
                {g.months.length > 1 && (
                  <TableGroupRow colSpan={cols}>
                    <span className="font-medium text-ink-muted">{m.label}</span>
                  </TableGroupRow>
                )}
                <DayRows rows={m.rows} showDeduction={showDeduction} />
                {g.months.length > 1 && (
                  <DayFooter label={`${m.label} total`} t={m.subtotal} showDeduction={showDeduction} />
                )}
              </Fragment>
            ))}
            <DayFooter label="Employee total" t={g.total} showDeduction={showDeduction} />
          </Fragment>
        ))}
        {grandTotal && <DayFooter label="Entity grand total" t={grandTotal} showDeduction={showDeduction} />}
      </TableBody>
    </Table>
  );
}

/* ---------------- Admin reports ---------------- */

export function AdminSummaryReport({ entities }) {
  const path = '/attendance/reports/summary';
  const r = useAdminReport(path);
  const data = r.applied ? r.data : null;
  return (
    <>
      <AdminReportFilters entities={entities} onGenerate={r.generate} onReset={r.reset}>
        {data && <ReportFiles path={path} query={r.fileQuery} />}
      </AdminReportFilters>
      {!r.applied && <EmptyState icon={Search} title="Choose an entity and select Generate" />}
      {r.applied && (
        <Shell error={r.error} loading={r.loading} data={data} empty={data?.groups.length === 0}>
          {data && (
            <div className="p-3">
              <Totals total={data.grandTotal} />
              <Notes report={data} />
              <SortControl sort={r.sort} onSort={r.onSort} />
              <SummaryTable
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

export function AdminDailyReport({ entities }) {
  const path = '/attendance/reports/daily';
  const r = useAdminReport(path);
  const data = r.applied ? r.data : null;
  return (
    <>
      <AdminReportFilters entities={entities} onGenerate={r.generate} onReset={r.reset}>
        {data && <ReportFiles path={path} query={r.fileQuery} />}
      </AdminReportFilters>
      {!r.applied && <EmptyState icon={Search} title="Choose an entity and select Generate" />}
      {r.applied && (
        <Shell error={r.error} loading={r.loading} data={data} empty={data?.groups.length === 0}>
          {data && (
            <div className="p-3">
              <Totals total={data.grandTotal} />
              <Notes report={data} />
              <SortControl sort={r.sort} onSort={r.onSort} />
              <DailyTable
                groups={data.groups}
                grandTotal={data.grandTotal}
                showEmployeeHeader
                showDeduction={data.showDeduction}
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

/* ---------------- Employee reports ---------------- */

export function OwnSummaryReport() {
  const path = '/me/attendance-reports/summary';
  const r = useOwnReport(path);
  return (
    <>
      <OwnReportFilters onGenerate={r.generate} onReset={r.reset}>
        {r.data && <ReportFiles path={path} query={r.query} />}
      </OwnReportFilters>
      <Shell error={r.error} loading={r.loading} data={r.data} empty={r.data?.sections.length === 0}>
        {r.data?.sections.map((s) => (
          <section key={s.entity.id} className="p-3">
            {r.data.sections.length > 1 && <h2 className="mb-2 font-heading text-heading text-ink">{s.entity.name}</h2>}
            <Totals total={s.grandTotal} />
            <Notes report={s} />
            <SummaryTable groups={s.groups} grandTotal={s.grandTotal} showEmployee={false} />
          </section>
        ))}
      </Shell>
    </>
  );
}

export function OwnDailyReport() {
  const path = '/me/attendance-reports/daily';
  const r = useOwnReport(path);
  return (
    <>
      <OwnReportFilters onGenerate={r.generate} onReset={r.reset}>
        {r.data && <ReportFiles path={path} query={r.query} />}
      </OwnReportFilters>
      <Shell error={r.error} loading={r.loading} data={r.data} empty={r.data?.sections.length === 0}>
        {r.data?.sections.map((s) => (
          <section key={s.entity.id} className="p-3">
            {r.data.sections.length > 1 && <h2 className="mb-2 font-heading text-heading text-ink">{s.entity.name}</h2>}
            <Totals total={s.group.total} />
            <Notes report={s} />
            <DailyTable
              groups={[s.group]}
              grandTotal={null}
              showEmployeeHeader={false}
              showDeduction={r.data.showDeduction}
            />
          </section>
        ))}
      </Shell>
    </>
  );
}
