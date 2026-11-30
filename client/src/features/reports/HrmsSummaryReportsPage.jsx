import { useCallback, useState } from 'react';
import { Navigate, useParams } from 'react-router';
import { Download, FileText } from 'lucide-react';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { FilterBar } from '../../components/ui/FilterBar.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { CodeChip, Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { Tabs } from '../../components/ui/Tabs.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { apiRequest, downloadFile } from '../../services/apiClient.js';
import { formatDate, formatMoney } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import { EntitySwitcher } from '../hrms/EntitySwitcher.jsx';
import { useActiveEntity } from '../hrms/useActiveEntity.js';

const thisMonth = () => new Date().toISOString().slice(0, 7);
const lastMonth = () => {
  const d = new Date();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - 1);
  return d.toISOString().slice(0, 7);
};
const q = (params) => new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null)).toString();

const DEDUCTION_TYPES = [
  ['LOP', 'Loss of pay'],
  ['ATTENDANCE_PENALTY', 'Attendance'],
  ['PENALTY', 'Penalties'],
  ['ADJUSTMENT', 'Adjustments'],
  ['LOAN', 'Loans'],
  ['STATUTORY', 'Statutory'],
  ['STRUCTURE', 'Fixed'],
];

const SUMMARY_REPORTS = [
  { tab: 'attendance', title: 'Monthly attendance', permission: 'attendance_reports.view' },
  { tab: 'absent-days', title: 'Absent days', permission: 'attendance_reports.view' },
  { tab: 'off-day-work', title: 'Week-off & holiday work', permission: 'attendance_reports.view' },
  { tab: 'deductions', title: 'Deductions', permission: 'payroll_runs.view' },
  { tab: 'statutory', title: 'Statutory contributions', permission: 'payroll_runs.view' },
];

/** /hrms/summary-reports/:tab — the Stage 14B summaries with Excel and PDF (rows 173, 175, 178, 179, 182). */
export function HrmsSummaryReportsPage() {
  const { tab } = useParams();
  const { hasPermission } = useAuth();
  const allowed = SUMMARY_REPORTS.filter((r) => hasPermission(r.permission));
  const current = allowed.find((r) => r.tab === tab);
  useDocumentTitle(current?.title ?? 'Summary reports');
  const { context, entityId, setEntityId, error } = useActiveEntity();
  if (!current) return allowed[0] ? <Navigate to={`/hrms/summary-reports/${allowed[0].tab}`} replace /> : null;
  return (
    <>
      <PageHeader
        eyebrow="HRMS · Reports"
        title="Summary reports"
        description="Month summaries from calculated attendance and from approved or locked payroll. Download as Excel or PDF."
        actions={<EntitySwitcher context={context} entityId={entityId} onChange={setEntityId} />}
      />
      <Tabs
        label="Summary reports"
        items={allowed.map((r) => ({ to: `/hrms/summary-reports/${r.tab}`, label: r.title }))}
        className="mb-4"
      />
      {error && <Alert tone="error">{error.message}</Alert>}
      {entityId && tab === 'attendance' && <MonthlyAttendance key={entityId} entityId={entityId} />}
      {entityId && tab === 'absent-days' && <AbsentDays key={entityId} entityId={entityId} />}
      {entityId && tab === 'off-day-work' && <OffDayWork key={entityId} entityId={entityId} />}
      {entityId && tab === 'deductions' && <Deductions key={entityId} entityId={entityId} />}
      {entityId && tab === 'statutory' && <Statutory key={entityId} entityId={entityId} />}
    </>
  );
}

function useReport(path, params) {
  const query = q(params);
  const load = useCallback((signal) => apiRequest(`${path}?${query}`, { signal }), [path, query]);
  return { ...useApiData(load), query };
}

function Downloads({ path, query, formats }) {
  const [error, setError] = useState(null);
  return (
    <>
      {formats.map((f) => (
        <Button
          key={f}
          variant="secondary"
          icon={f === 'pdf' ? FileText : Download}
          onClick={async () => {
            setError(null);
            try {
              await downloadFile(`${path}?${query}&format=${f}`);
            } catch (err) {
              setError(err.message);
            }
          }}
        >
          {f === 'pdf' ? 'PDF' : 'Excel'}
        </Button>
      ))}
      {error && <Alert tone="error">{error}</Alert>}
    </>
  );
}

function Shell({ error, loading, data, empty, children }) {
  if (error) return <Alert tone="error">{error.message}</Alert>;
  if (loading && !data) return <Spinner />;
  if (data && empty) return <EmptyState icon={FileText} title="Nothing for this selection" />;
  return children;
}

function MonthlyAttendance({ entityId }) {
  const [month, setMonth] = useState(thisMonth());
  const path = '/attendance/reports/monthly';
  const { data, error, loading, query } = useReport(path, { entityId, month });
  return (
    <>
      <FilterBar>
        <TextField label="Month" type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
        <Downloads path={path} query={query} formats={['xlsx', 'pdf']} />
      </FilterBar>
      <Shell error={error} loading={loading} data={data} empty={data?.rows.length === 0}>
        {data && (
          <Table busy={loading}>
            <TableHead>
              <Th>Employee</Th>
              <Th>Present</Th>
              <Th>Half</Th>
              <Th>Absent</Th>
              <Th>Leave</Th>
              <Th>Holiday · week off</Th>
              <Th>To review</Th>
              <Th>Worked</Th>
              <Th>Late · early · short (min)</Th>
              <Th>Payable days</Th>
            </TableHead>
            <TableBody>
              {data.rows.map((r) => (
                <Tr key={r.employeeId}>
                  <Td>
                    {r.name} <CodeChip>{r.employeeCode}</CodeChip>
                  </Td>
                  <Td className="font-mono">{r.present}</Td>
                  <Td className="font-mono">{r.halfDay}</Td>
                  <Td className="font-mono">{r.absent}</Td>
                  <Td className="font-mono">{r.leave}</Td>
                  <Td className="font-mono">
                    {r.holiday} · {r.weekOff}
                  </Td>
                  <Td className="font-mono">{r.unresolved}</Td>
                  <Td className="font-mono">{r.workedHours}</Td>
                  <Td className="font-mono">
                    {r.lateMinutes} · {r.earlyMinutes} · {r.shortMinutes}
                  </Td>
                  <Td className="font-mono">{r.payableDays}</Td>
                </Tr>
              ))}
            </TableBody>
          </Table>
        )}
      </Shell>
    </>
  );
}

function OffDayWork({ entityId }) {
  const [from, setFrom] = useState(`${thisMonth()}-01`);
  const [to, setTo] = useState(new Date().toISOString().slice(0, 10));
  const path = '/attendance/reports/off-day-work';
  const { data, error, loading, query } = useReport(path, { entityId, from, to });
  return (
    <>
      <FilterBar>
        <TextField label="From" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <TextField label="To" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        <Downloads path={path} query={query} formats={['xlsx']} />
      </FilterBar>
      <Shell error={error} loading={loading} data={data} empty={data?.rows.length === 0}>
        {data && (
          <Table busy={loading}>
            <TableHead>
              <Th>Date</Th>
              <Th>Employee</Th>
              <Th>Day</Th>
              <Th>Worked</Th>
              <Th>Approved overtime</Th>
            </TableHead>
            <TableBody>
              {data.rows.map((r) => (
                <Tr key={`${r.employeeId}-${r.date}`}>
                  <Td className="whitespace-nowrap">{formatDate(r.date)}</Td>
                  <Td>
                    {r.name} <CodeChip>{r.employeeCode}</CodeChip>
                  </Td>
                  <Td>{r.dayType}</Td>
                  <Td className="font-mono">{r.workedHours}</Td>
                  <Td className="text-ink-muted">
                    {r.overtimeRequest ? `${r.approvedOvertimeMinutes} min (${r.overtimeRequest})` : 'Recorded only'}
                  </Td>
                </Tr>
              ))}
            </TableBody>
          </Table>
        )}
      </Shell>
    </>
  );
}

function MonthRange({ from, to, setFrom, setTo }) {
  return (
    <>
      <TextField label="From month" type="month" value={from} onChange={(e) => setFrom(e.target.value)} />
      <TextField label="To month" type="month" value={to} onChange={(e) => setTo(e.target.value)} />
    </>
  );
}

function Deductions({ entityId }) {
  const { hasPermission } = useAuth();
  const [from, setFrom] = useState(lastMonth());
  const [to, setTo] = useState(lastMonth());
  const path = '/payroll/reports/deductions';
  const { data, error, loading, query } = useReport(path, { entityId, from, to });
  return (
    <>
      <FilterBar>
        <MonthRange from={from} to={to} setFrom={setFrom} setTo={setTo} />
        {hasPermission('payroll_runs.export') && <Downloads path={path} query={query} formats={['xlsx', 'pdf']} />}
      </FilterBar>
      <p className="mb-3 text-small text-ink-muted">Approved and locked payroll months only.</p>
      <Shell error={error} loading={loading} data={data} empty={data?.rows.length === 0}>
        {data && (
          <Table busy={loading}>
            <TableHead>
              <Th>Month</Th>
              <Th>Employee</Th>
              {DEDUCTION_TYPES.map(([k, label]) => (
                <Th key={k}>{label}</Th>
              ))}
              <Th>Total</Th>
            </TableHead>
            <TableBody>
              {data.rows.map((r) => (
                <Tr key={`${r.month}-${r.employeeId}`}>
                  <Td className="font-mono">{r.month}</Td>
                  <Td>
                    {r.name} <CodeChip>{r.employeeCode}</CodeChip>
                  </Td>
                  {DEDUCTION_TYPES.map(([k]) => (
                    <Td key={k} className="font-mono">
                      {r[k] ? formatMoney(r[k]) : '—'}
                    </Td>
                  ))}
                  <Td className="font-mono font-medium">{formatMoney(r.total)}</Td>
                </Tr>
              ))}
            </TableBody>
          </Table>
        )}
      </Shell>
    </>
  );
}

function Statutory({ entityId }) {
  const { hasPermission } = useAuth();
  const [from, setFrom] = useState(lastMonth());
  const [to, setTo] = useState(lastMonth());
  const path = '/payroll/reports/statutory';
  const { data, error, loading, query } = useReport(path, { entityId, from, to });
  return (
    <>
      <FilterBar>
        <MonthRange from={from} to={to} setFrom={setFrom} setTo={setTo} />
        {hasPermission('payroll_runs.export') && <Downloads path={path} query={query} formats={['xlsx', 'pdf']} />}
      </FilterBar>
      <p className="mb-3 text-small text-ink-muted">
        Approved and locked payroll months only. Rates come from Payroll setup — confirm them before filing.
      </p>
      <Shell error={error} loading={loading} data={data} empty={data?.rows.length === 0}>
        {data && (
          <Table busy={loading}>
            <TableHead>
              <Th>Month</Th>
              <Th>Rule</Th>
              <Th>Employee</Th>
              <Th>Base</Th>
              <Th>Employee share</Th>
              <Th>Employer share</Th>
              <Th>Total</Th>
            </TableHead>
            <TableBody>
              {data.rows.map((r) => (
                <Tr key={`${r.month}-${r.rule}-${r.employeeId}`}>
                  <Td className="font-mono">{r.month}</Td>
                  <Td>{r.rule}</Td>
                  <Td>
                    {r.name} <CodeChip>{r.employeeCode}</CodeChip>
                  </Td>
                  <Td className="font-mono">{r.base != null ? formatMoney(r.base) : '—'}</Td>
                  <Td className="font-mono">{formatMoney(r.employee)}</Td>
                  <Td className="font-mono">{formatMoney(r.employer)}</Td>
                  <Td className="font-mono font-medium">{formatMoney(r.total)}</Td>
                </Tr>
              ))}
            </TableBody>
          </Table>
        )}
      </Shell>
    </>
  );
}

function AbsentDays({ entityId }) {
  const [month, setMonth] = useState(thisMonth());
  const path = '/attendance/reports/absent-days';
  const { data, error, loading, query } = useReport(path, { entityId, month });
  const total = data?.rows.reduce((s, r) => s + r.absentDays, 0) ?? 0;
  return (
    <>
      <FilterBar>
        <TextField label="Month" type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
        <Downloads path={path} query={query} formats={['xlsx']} />
      </FilterBar>
      <p className="mb-3 text-small text-ink-muted">
        A working day with no punch counts as absent. Weekly offs, holidays, approved leave, future days and days
        outside the person&apos;s time in this entity are not counted.
        {data?.countedTo && ` Counted up to ${formatDate(data.countedTo)} · ${total} absent days in total.`}
      </p>
      {data?.daysWithoutShift > 0 && (
        <Alert tone="warning">
          No shift is set up for some people, so weekly offs are not known and {data.daysWithoutShift} of their days
          (weekends included) were treated as working days. Set up shifts to make this report exact.
        </Alert>
      )}
      <Shell error={error} loading={loading} data={data} empty={data?.rows.length === 0}>
        {data && (
          <Table busy={loading}>
            <TableHead>
              <Th>Employee</Th>
              <Th>Working days</Th>
              <Th>Absent days</Th>
              <Th>Absent dates</Th>
            </TableHead>
            <TableBody>
              {data.rows.map((r) => (
                <Tr key={r.employeeId}>
                  <Td>
                    {r.name} <CodeChip>{r.employeeCode}</CodeChip>
                  </Td>
                  <Td className="font-mono">{r.workingDays}</Td>
                  <Td className="font-mono font-medium">{r.absentDays}</Td>
                  <Td className="text-small text-ink-muted">{r.absentDates || '—'}</Td>
                </Tr>
              ))}
            </TableBody>
          </Table>
        )}
      </Shell>
    </>
  );
}
