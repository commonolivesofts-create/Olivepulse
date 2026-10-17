import { useCallback } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Alert } from '../../components/ui/Alert.jsx';
import { Avatar } from '../../components/ui/Avatar.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { SearchInput } from '../../components/ui/SearchInput.jsx';
import { FilterSelect } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { StatGrid } from '../../components/ui/StatGrid.jsx';
import { Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { Tabs } from '../../components/ui/Tabs.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDate, formatDateTime } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import { formatMinutes } from '../tasks/taskLabels.js';
import { DailyUpdatesTabs, DayStateBadge } from './DailyReportParts.jsx';
import { DAY_STATES, dayOffLabel, excuseLabel } from './dailyReportLabels.js';
import { fetchTeamDay, fetchTeamPeriod } from './dailyReportsApi.js';

const STATE_OPTIONS = [
  { value: '', label: 'Everyone' },
  ...['MISSING', 'DUE', 'SUBMITTED_LATE', 'SUBMITTED', 'EXCUSED', 'NOT_REQUIRED', 'NON_WORKING'].map((state) => ({
    value: state,
    label: DAY_STATES[state].label,
  })),
];

/** URL search params as an object, and a setter that keeps the others. */
function useFilters() {
  const [searchParams, setSearchParams] = useSearchParams();
  const update = useCallback(
    (changes) =>
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        for (const [key, value] of Object.entries(changes)) {
          if (value === '' || value == null) next.delete(key);
          else next.set(key, String(value));
        }
        return next;
      }),
    [setSearchParams],
  );
  return { searchParams, queryKey: searchParams.toString(), update };
}

function Header() {
  return (
    <>
      <PageHeader title="Daily updates" />
      <DailyUpdatesTabs />
      <Tabs
        label="Team views"
        className="mb-4"
        items={[
          { to: '/daily-updates/team', label: 'One day' },
          { to: '/daily-updates/team/period', label: 'Period' },
        ]}
      />
    </>
  );
}

function Person({ employee }) {
  return (
    <span className="flex items-center gap-2">
      <Avatar name={employee.displayName} />
      <span className="min-w-0">
        <Link
          to={`/daily-updates/people/${employee.id}`}
          className="font-medium text-ink hover:text-primary hover:underline"
        >
          {employee.displayName}
        </Link>
        {employee.manager && (
          <span className="block text-caption text-ink-muted">Reports to {employee.manager.displayName}</span>
        )}
      </span>
    </span>
  );
}

/** /daily-updates/team — one day for everyone you oversee (decisions D-53, D-56). */
export function TeamDayPage() {
  useDocumentTitle('Team daily updates');
  const { hasPermission } = useAuth();
  const { searchParams, queryKey, update } = useFilters();
  const load = useCallback(
    (signal) => fetchTeamDay(Object.fromEntries(new URLSearchParams(queryKey)), signal),
    [queryKey],
  );
  const { data, error, loading } = useApiData(load);
  const onSearch = useCallback((q) => update({ q }), [update]);
  const link = (state) => {
    const params = new URLSearchParams(queryKey);
    params.set('state', state);
    return `/daily-updates/team?${params}`;
  };

  return (
    <>
      <Header />
      {loading && !data && <Spinner />}
      {error && <Alert tone="error">{error.fieldErrors?.date ?? error.message}</Alert>}
      {data && !data.setup && <Alert tone="info">Daily reporting is not set up yet.</Alert>}
      {data?.setup && (
        <div className="flex flex-col gap-4">
          <Panel
            title={data.date === data.today ? `Today · ${formatDate(data.date)}` : formatDate(data.date)}
            description={`${data.summary.people} ${data.summary.people === 1 ? 'person' : 'people'} · drafts count as not submitted`}
          >
            <StatGrid
              columns={4}
              items={[
                { label: 'Submitted', value: data.summary.submitted, to: link('SUBMITTED') },
                { label: 'Late', value: data.summary.late, to: link('SUBMITTED_LATE'), tone: 'warning' },
                { label: 'Missing', value: data.summary.missing, to: link('MISSING'), tone: 'danger' },
                { label: data.date === data.today ? 'Due today' : 'Due', value: data.summary.due, to: link('DUE') },
              ]}
            />
          </Panel>

          <Panel bodyClassName="">
            <div className="flex flex-col flex-wrap gap-2 border-b border-line p-3 sm:flex-row sm:items-end">
              <TextField
                label="Day"
                type="date"
                value={searchParams.get('date') ?? data.date}
                max={data.today}
                onChange={(e) => update({ date: e.target.value })}
              />
              <div className="sm:min-w-64 sm:flex-1">
                <SearchInput
                  value={searchParams.get('q') ?? ''}
                  onChange={onSearch}
                  placeholder="Search name or code…"
                />
              </div>
              <FilterSelect
                label="State"
                value={searchParams.get('state') ?? ''}
                options={STATE_OPTIONS}
                onChange={(state) => update({ state })}
              />
            </div>
            {data.rows.length === 0 ? (
              <p className="p-4 text-ink-muted">Nobody matches.</p>
            ) : (
              <Table busy={loading}>
                <TableHead>
                  <Th>Person</Th>
                  <Th>State</Th>
                  <Th>Details</Th>
                  <Th>
                    <span className="sr-only">Actions</span>
                  </Th>
                </TableHead>
                <TableBody>
                  {data.rows.map((row) => (
                    <Tr key={row.employee.id}>
                      <Td>
                        <Person employee={row.employee} />
                      </Td>
                      <Td>
                        <DayStateBadge state={row.state} />
                      </Td>
                      <Td className="text-small text-ink-muted">
                        {row.report
                          ? `${formatDateTime(row.report.submittedAt)} · ${row.report.entries} ${row.report.entries === 1 ? 'entry' : 'entries'}${row.report.minutes ? ` · ${formatMinutes(row.report.minutes)}` : ''}`
                          : row.excuse
                            ? excuseLabel(row.excuse.reasonCode)
                            : (dayOffLabel(row) ?? '')}
                      </Td>
                      <Td>
                        {row.report && hasPermission('daily_reports.view') && (
                          <Link
                            to={`/daily-updates/${row.report.id}`}
                            className="font-medium text-primary hover:underline"
                          >
                            Read report
                          </Link>
                        )}
                      </Td>
                    </Tr>
                  ))}
                </TableBody>
              </Table>
            )}
          </Panel>
        </div>
      )}
    </>
  );
}

/** /daily-updates/team/period — counts per person over up to 31 days (D-56). */
export function TeamPeriodPage() {
  useDocumentTitle('Team daily updates by period');
  const { searchParams, queryKey, update } = useFilters();
  const load = useCallback(
    (signal) => fetchTeamPeriod(Object.fromEntries(new URLSearchParams(queryKey)), signal),
    [queryKey],
  );
  const { data, error, loading } = useApiData(load);
  const onSearch = useCallback((q) => update({ q }), [update]);

  return (
    <>
      <Header />
      {loading && !data && <Spinner />}
      {error && <Alert tone="error">{error.fieldErrors?.from ?? error.message}</Alert>}
      {data && !data.setup && <Alert tone="info">Daily reporting is not set up yet.</Alert>}
      {data?.setup && (
        <div className="flex flex-col gap-4">
          <Panel
            title={`${formatDate(data.from)} – ${formatDate(data.to)}`}
            description={`${data.summary.people} ${data.summary.people === 1 ? 'person' : 'people'}`}
          >
            <StatGrid
              columns={4}
              items={[
                { label: 'Expected', value: data.summary.expected },
                { label: 'Submitted', value: data.summary.submitted },
                { label: 'Late', value: data.summary.late, tone: 'warning' },
                { label: 'Missing', value: data.summary.missing, tone: 'danger' },
              ]}
            />
          </Panel>
          <Panel bodyClassName="">
            <div className="flex flex-col flex-wrap gap-2 border-b border-line p-3 sm:flex-row sm:items-end">
              <TextField
                label="From"
                type="date"
                value={searchParams.get('from') ?? data.from}
                max={data.today}
                onChange={(e) => update({ from: e.target.value })}
              />
              <TextField
                label="To"
                type="date"
                value={searchParams.get('to') ?? data.to}
                max={data.today}
                onChange={(e) => update({ to: e.target.value })}
                hint="At most 31 days"
              />
              <div className="sm:min-w-64 sm:flex-1">
                <SearchInput
                  value={searchParams.get('q') ?? ''}
                  onChange={onSearch}
                  placeholder="Search name or code…"
                />
              </div>
            </div>
            {data.rows.length === 0 ? (
              <p className="p-4 text-ink-muted">Nobody matches.</p>
            ) : (
              <Table busy={loading} minWidth="min-w-150">
                <TableHead>
                  <Th>Person</Th>
                  <Th>Expected</Th>
                  <Th>Submitted</Th>
                  <Th>Late</Th>
                  <Th>Missing</Th>
                  <Th>Excused</Th>
                </TableHead>
                <TableBody>
                  {data.rows.map((row) => (
                    <Tr key={row.employee.id}>
                      <Td>
                        <Person employee={row.employee} />
                        {!row.required && (
                          <span className="mt-0.5 block text-caption text-ink-muted">Reporting optional</span>
                        )}
                      </Td>
                      <Td className="tabular-nums">{row.expected}</Td>
                      <Td className="tabular-nums">{row.submitted}</Td>
                      <Td className="tabular-nums">{row.late}</Td>
                      <Td className={`tabular-nums ${row.missing ? 'font-semibold text-danger-text' : ''}`}>
                        {row.missing}
                      </Td>
                      <Td className="tabular-nums">{row.excused}</Td>
                    </Tr>
                  ))}
                </TableBody>
              </Table>
            )}
          </Panel>
        </div>
      )}
    </>
  );
}
