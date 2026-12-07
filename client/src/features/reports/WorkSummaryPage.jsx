import { useCallback } from 'react';
import { Link, useParams } from 'react-router';
import { ListChecks, MessageSquareWarning, UsersRound } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { BackLink } from '../../components/ui/BackLink.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { Pagination } from '../../components/ui/Pagination.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { StatGrid } from '../../components/ui/StatGrid.jsx';
import { CountLink, SortTh, Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDate } from '../../utils/format.js';
import { TaskTable } from '../tasks/TaskTable.jsx';
import { formatMinutes } from '../tasks/taskLabels.js';
import {
  Definitions,
  PageSizeSelect,
  PersonCell,
  ReportFilters,
  ReportsHeader,
  SavedDaysNote,
} from './ReportParts.jsx';
import { useReportParams } from './useReportParams.js';
import { TASK_KINDS, rateLabel, reportLink } from './reportLabels.js';
import { fetchReport } from './reportsApi.js';

const SUMMARY_DEFINITIONS = [
  {
    label: 'Tasks assigned',
    value: 'Tasks given to the person during the period (also when they created it for themselves).',
  },
  {
    label: 'Tasks completed',
    value:
      'Tasks the person moved to Completed during the period. A task reassigned later still counts for whoever completed it.',
  },
  {
    label: 'Tasks overdue',
    value:
      'Tasks assigned to the person that were still open and past their due time at the end of the period — or now, for a period that ends today.',
  },
  {
    label: 'Logged time',
    value:
      'Minutes written in submitted daily updates (self-reported, not tracked). "—" means no time was entered, which is not the same as zero.',
  },
  { label: 'Blockers', value: 'Submitted daily updates that mention a blocker.' },
  { label: 'Compliance', value: 'Daily updates submitted ÷ expected days, as in the Daily submission register.' },
  {
    label: 'Not a score',
    value:
      'These are signals to start a conversation, not a rating of anyone’s value or performance. Only tasks you may see are counted.',
  },
];

const PATH = '/employees';

/** /reports/employees — Employee work summary (spec 6.2, D-78). */
export function WorkSummaryPage() {
  useDocumentTitle('Employee work summary');
  const { params, queryKey, update, onSort } = useReportParams();
  const load = useCallback(
    (signal) => fetchReport(PATH, Object.fromEntries(new URLSearchParams(queryKey)), signal),
    [queryKey],
  );
  const { data, meta, error, loading } = useApiData(load);
  const sortProps = { sort: params.sort ?? 'name', order: params.order ?? 'asc', onSort };
  const tasks = (row, kind) =>
    reportLink(`/reports/employees/${row.employee.id}/tasks`, params, { employeeId: '', managerId: '', kind });
  const blockers = (row) =>
    reportLink(`/reports/employees/${row.employee.id}/blockers`, params, { employeeId: '', managerId: '' });
  const missing = (row) =>
    reportLink('/reports/daily-compliance/days', params, {
      employeeId: row.employee.id,
      managerId: '',
      group: 'missing',
    });

  return (
    <>
      <ReportsHeader />
      {error && <Alert tone="error">{error.fieldErrors?.from ?? error.fieldErrors?.to ?? error.message}</Alert>}
      {loading && !data && <Spinner />}
      {data && !data.setup && (
        <Alert tone="info">Reports need the work calendar (its time zone): an Admin needs to set it up.</Alert>
      )}
      {data?.setup && (
        <div className="flex flex-col gap-4">
          <Panel bodyClassName="">
            <ReportFilters path={PATH} params={params} update={update} period={data.period} />
            <div className="flex flex-col gap-3 p-3">
              <StatGrid
                columns={4}
                items={[
                  { label: 'People', value: data.totals.people },
                  { label: 'Tasks assigned', value: data.totals.assigned },
                  { label: 'Tasks completed', value: data.totals.completed },
                  { label: 'Tasks overdue', value: data.totals.overdue, tone: 'danger' },
                  { label: 'Logged time', value: formatMinutes(data.totals.loggedMinutes) },
                  { label: 'Reports with blockers', value: data.totals.blockers, tone: 'warning' },
                  { label: 'Missing daily updates', value: data.totals.missing, tone: 'danger' },
                  { label: 'Compliance', value: rateLabel(data.totals.rate) },
                ]}
              />
              <SavedDaysNote liveDays={data.totals.liveDays} />
            </div>
            {data.rows.length === 0 ? (
              <EmptyState icon={UsersRound} title="Nobody to show">
                Nobody in this period matches the filters.
              </EmptyState>
            ) : (
              <>
                <Table busy={loading} minWidth="min-w-200">
                  <TableHead>
                    <SortTh column="name" {...sortProps}>
                      Person
                    </SortTh>
                    <SortTh column="assigned" firstOrder="desc" {...sortProps}>
                      Assigned
                    </SortTh>
                    <SortTh column="completed" firstOrder="desc" {...sortProps}>
                      Completed
                    </SortTh>
                    <SortTh column="overdue" firstOrder="desc" {...sortProps}>
                      Overdue
                    </SortTh>
                    <SortTh column="loggedMinutes" firstOrder="desc" {...sortProps}>
                      Logged time
                    </SortTh>
                    <SortTh column="blockers" firstOrder="desc" {...sortProps}>
                      Blockers
                    </SortTh>
                    <SortTh column="missing" firstOrder="desc" {...sortProps}>
                      Missing days
                    </SortTh>
                    <SortTh column="rate" {...sortProps}>
                      Compliance
                    </SortTh>
                  </TableHead>
                  <TableBody>
                    {data.rows.map((row) => {
                      const name = row.employee.displayName;
                      return (
                        <Tr key={row.employee.id}>
                          <Td>
                            <PersonCell employee={row.employee} />
                          </Td>
                          <Td>
                            <CountLink
                              value={row.assigned}
                              to={tasks(row, 'assigned')}
                              label={`${row.assigned} tasks assigned to ${name}`}
                            />
                          </Td>
                          <Td>
                            <CountLink
                              value={row.completed}
                              to={tasks(row, 'completed')}
                              label={`${row.completed} tasks completed by ${name}`}
                            />
                          </Td>
                          <Td>
                            <CountLink
                              value={row.overdue}
                              to={tasks(row, 'overdue')}
                              tone="danger"
                              label={`${row.overdue} overdue tasks of ${name}`}
                            />
                          </Td>
                          <Td className="tabular-nums">{formatMinutes(row.loggedMinutes)}</Td>
                          <Td>
                            <CountLink
                              value={row.blockers}
                              to={blockers(row)}
                              tone="warning"
                              label={`${row.blockers} updates with blockers from ${name}`}
                            />
                          </Td>
                          <Td>
                            <CountLink
                              value={row.missing}
                              to={missing(row)}
                              tone="danger"
                              label={`${row.missing} missing days for ${name}`}
                            />
                          </Td>
                          <Td className="tabular-nums">{rateLabel(row.rate)}</Td>
                        </Tr>
                      );
                    })}
                  </TableBody>
                </Table>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pr-3">
                  <Pagination
                    page={meta.page}
                    limit={meta.limit}
                    total={meta.total}
                    onPageChange={(page) => update({ page })}
                  />
                  <PageSizeSelect params={params} update={update} />
                </div>
              </>
            )}
          </Panel>
          <Definitions items={SUMMARY_DEFINITIONS} />
        </div>
      )}
    </>
  );
}

/** /reports/employees/:employeeId/tasks?kind=… — the tasks behind a work-summary number. */
export function PersonTasksPage() {
  const { employeeId } = useParams();
  const { params, queryKey, update } = useReportParams();
  const kind = TASK_KINDS[params.kind] ?? TASK_KINDS.assigned;
  useDocumentTitle(kind.title);
  const path = `/employees/${employeeId}/tasks`;
  const load = useCallback(
    (signal) => fetchReport(path, { kind: 'assigned', ...Object.fromEntries(new URLSearchParams(queryKey)) }, signal),
    [path, queryKey],
  );
  const { data, meta, error, loading } = useApiData(load);

  return (
    <>
      <BackLink to={reportLink('/reports/employees', params)}>Employee work summary</BackLink>
      <ReportsHeader />
      {error && (
        <Alert tone="error">{error.status === 404 ? 'This person is not in your reports.' : error.message}</Alert>
      )}
      {loading && !data && <Spinner />}
      {data?.setup && (
        <Panel
          title={`${kind.title} — ${data.employee.displayName}`}
          description={kind.description}
          icon={ListChecks}
          bodyClassName=""
        >
          <ReportFilters
            path={path}
            params={{ kind: 'assigned', ...params }}
            update={update}
            period={data.period}
            peopleFilters={false}
          />
          {data.rows.length === 0 ? (
            <EmptyState icon={ListChecks} title="No tasks in this period" />
          ) : (
            <>
              <TaskTable rows={data.rows} busy={loading} />
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pr-3">
                <Pagination
                  page={meta.page}
                  limit={meta.limit}
                  total={meta.total}
                  onPageChange={(page) => update({ page })}
                />
                <PageSizeSelect params={params} update={update} />
              </div>
            </>
          )}
        </Panel>
      )}
    </>
  );
}

/** /reports/employees/:employeeId/blockers — daily updates with blockers. */
export function PersonBlockersPage() {
  useDocumentTitle('Blockers');
  const { employeeId } = useParams();
  const { params, queryKey, update } = useReportParams();
  const path = `/employees/${employeeId}/blockers`;
  const load = useCallback(
    (signal) => fetchReport(path, Object.fromEntries(new URLSearchParams(queryKey)), signal),
    [path, queryKey],
  );
  const { data, meta, error, loading } = useApiData(load);

  return (
    <>
      <BackLink to={reportLink('/reports/employees', params)}>Employee work summary</BackLink>
      <ReportsHeader />
      {error && (
        <Alert tone="error">{error.status === 404 ? 'This person is not in your reports.' : error.message}</Alert>
      )}
      {loading && !data && <Spinner />}
      {data?.setup && (
        <Panel title={`Blockers — ${data.employee.displayName}`} icon={MessageSquareWarning} bodyClassName="">
          <ReportFilters path={path} params={params} update={update} period={data.period} peopleFilters={false} />
          {data.rows.length === 0 ? (
            <EmptyState icon={MessageSquareWarning} title="No blockers in this period" />
          ) : (
            <>
              <Table busy={loading} minWidth="min-w-150">
                <TableHead>
                  <Th>Date</Th>
                  <Th>Blockers</Th>
                </TableHead>
                <TableBody>
                  {data.rows.map((row) => (
                    <Tr key={row.id}>
                      <Td className="align-top whitespace-nowrap">
                        {data.canReadReports ? (
                          <Link to={`/daily-updates/${row.id}`} className="text-primary hover:underline">
                            {formatDate(row.date)}
                          </Link>
                        ) : (
                          formatDate(row.date)
                        )}
                      </Td>
                      <Td className="whitespace-pre-line">
                        {row.blockers ?? <span className="text-ink-muted">Not visible to you</span>}
                      </Td>
                    </Tr>
                  ))}
                </TableBody>
              </Table>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pr-3">
                <Pagination
                  page={meta.page}
                  limit={meta.limit}
                  total={meta.total}
                  onPageChange={(page) => update({ page })}
                />
                <PageSizeSelect params={params} update={update} />
              </div>
            </>
          )}
        </Panel>
      )}
    </>
  );
}
