import { useCallback } from 'react';
import { Link } from 'react-router';
import { ClipboardCheck } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { BackLink } from '../../components/ui/BackLink.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { Pagination } from '../../components/ui/Pagination.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { FilterSelect } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { StatGrid } from '../../components/ui/StatGrid.jsx';
import { CountLink, SortTh, Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDate, formatDateTime } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import { DayStateBadge } from '../dailyReports/DailyReportParts.jsx';
import { excuseLabel } from '../dailyReports/dailyReportLabels.js';
import {
  Definitions,
  PageSizeSelect,
  PersonCell,
  ReportFilters,
  ReportsHeader,
  SavedDaysNote,
} from './ReportParts.jsx';
import { useReportParams } from './useReportParams.js';
import { DAY_GROUPS, rateLabel, reportLink } from './reportLabels.js';
import { fetchReport } from './reportsApi.js';

const REGISTER_DEFINITIONS = [
  {
    label: 'Expected days',
    value:
      'Working days on which the person had to write a daily update: not before their start, not excused, not a weekend or holiday, and while their reporting was required.',
  },
  { label: 'Submitted', value: 'Expected days with a submitted update; on time or late. Drafts do not count.' },
  { label: 'Late', value: 'Submitted after the deadline (plus grace) of that day, as saved when it was submitted.' },
  { label: 'Missing', value: 'Expected days whose deadline has passed without a submitted update.' },
  {
    label: 'Excused / Exempt',
    value: 'Days excused (leave, sick …) or on which reporting was optional; never counted as missing.',
  },
  {
    label: 'Compliance',
    value:
      'Submitted ÷ expected days, in %. Today is left out until its deadline has passed. Late updates count as submitted and are shown separately.',
  },
];

const PATH = '/daily-compliance';

/** /reports/daily-compliance — Daily submission register (spec 6.2, D-77). */
export function DailyRegisterPage() {
  useDocumentTitle('Daily submission register');
  const { params, queryKey, update, onSort } = useReportParams();
  const load = useCallback(
    (signal) => fetchReport(PATH, Object.fromEntries(new URLSearchParams(queryKey)), signal),
    [queryKey],
  );
  const { data, meta, error, loading } = useApiData(load);
  const sort = params.sort ?? 'name';
  const order = params.order ?? 'asc';
  const sortProps = { sort, order, onSort };
  const days = (row, group) =>
    reportLink('/reports/daily-compliance/days', params, { employeeId: row.employee.id, managerId: '', group });

  return (
    <>
      <ReportsHeader />
      {error && <Alert tone="error">{error.fieldErrors?.from ?? error.fieldErrors?.to ?? error.message}</Alert>}
      {loading && !data && <Spinner />}
      {data && !data.setup && (
        <Alert tone="info">Daily reporting is not set up yet: an Admin needs to set up the work calendar.</Alert>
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
                  { label: 'Expected days', value: data.totals.expected },
                  { label: 'Submitted', value: data.totals.submitted },
                  { label: 'Late', value: data.totals.late, tone: 'warning' },
                  { label: 'Missing', value: data.totals.missing, tone: 'danger' },
                  { label: 'Excused', value: data.totals.excused },
                  { label: 'Exempt', value: data.totals.exempt },
                  { label: 'Compliance', value: rateLabel(data.totals.rate) },
                ]}
              />
              <SavedDaysNote liveDays={data.totals.liveDays} />
            </div>
            {data.rows.length === 0 ? (
              <EmptyState icon={ClipboardCheck} title="Nobody to show">
                Nobody in this period matches the filters.
              </EmptyState>
            ) : (
              <>
                <Table busy={loading} minWidth="min-w-200">
                  <TableHead>
                    <SortTh column="name" {...sortProps}>
                      Person
                    </SortTh>
                    <SortTh column="expected" firstOrder="desc" {...sortProps}>
                      Expected
                    </SortTh>
                    <SortTh column="submitted" firstOrder="desc" {...sortProps}>
                      Submitted
                    </SortTh>
                    <SortTh column="onTime" firstOrder="desc" {...sortProps}>
                      On time
                    </SortTh>
                    <SortTh column="late" firstOrder="desc" {...sortProps}>
                      Late
                    </SortTh>
                    <SortTh column="missing" firstOrder="desc" {...sortProps}>
                      Missing
                    </SortTh>
                    <SortTh column="excused" firstOrder="desc" {...sortProps}>
                      Excused
                    </SortTh>
                    <SortTh column="exempt" firstOrder="desc" {...sortProps}>
                      Exempt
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
                              value={row.expected}
                              to={days(row, 'expected')}
                              label={`${row.expected} expected days for ${name}`}
                            />
                          </Td>
                          <Td>
                            <CountLink
                              value={row.submitted}
                              to={days(row, 'submitted')}
                              label={`${row.submitted} submitted days for ${name}`}
                            />
                          </Td>
                          <Td>
                            <CountLink
                              value={row.onTime}
                              to={days(row, 'on_time')}
                              label={`${row.onTime} on-time days for ${name}`}
                            />
                          </Td>
                          <Td>
                            <CountLink
                              value={row.late}
                              to={days(row, 'late')}
                              tone="warning"
                              label={`${row.late} late days for ${name}`}
                            />
                          </Td>
                          <Td>
                            <CountLink
                              value={row.missing}
                              to={days(row, 'missing')}
                              tone="danger"
                              label={`${row.missing} missing days for ${name}`}
                            />
                          </Td>
                          <Td>
                            <CountLink
                              value={row.excused}
                              to={days(row, 'excused')}
                              label={`${row.excused} excused days for ${name}`}
                            />
                          </Td>
                          <Td>
                            <CountLink
                              value={row.exempt}
                              to={days(row, 'exempt')}
                              label={`${row.exempt} optional days for ${name}`}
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
          <Definitions items={REGISTER_DEFINITIONS} />
        </div>
      )}
    </>
  );
}

const DAYS_PATH = '/daily-compliance/days';

/** /reports/daily-compliance/days — the days behind a register number (drill-down, D-80). */
export function RegisterDaysPage() {
  useDocumentTitle('Daily submission register — days');
  const { me, hasPermission } = useAuth();
  // Your own reports, or — with daily_reports.view — the submitted reports of people you oversee.
  const canOpen = (row) => row.employee.id === Number(me.employee.id) || hasPermission('daily_reports.view');
  const { params, queryKey, update, onSort } = useReportParams();
  const load = useCallback(
    (signal) => fetchReport(DAYS_PATH, Object.fromEntries(new URLSearchParams(queryKey)), signal),
    [queryKey],
  );
  const { data, meta, error, loading } = useApiData(load);
  const sortProps = { sort: params.sort ?? 'date', order: params.order ?? 'desc', onSort };

  return (
    <>
      <BackLink to={reportLink('/reports/daily-compliance', params, { employeeId: '' })}>
        Daily submission register
      </BackLink>
      <ReportsHeader />
      {error && <Alert tone="error">{error.fieldErrors?.from ?? error.fieldErrors?.to ?? error.message}</Alert>}
      {loading && !data && <Spinner />}
      {data && !data.setup && <Alert tone="info">Daily reporting is not set up yet.</Alert>}
      {data?.setup && (
        <Panel
          title="Days"
          description={meta ? `${meta.total} ${meta.total === 1 ? 'day' : 'days'}` : undefined}
          bodyClassName=""
        >
          <ReportFilters path={DAYS_PATH} params={params} update={update} period={data.period}>
            <FilterSelect
              label="Days"
              value={params.group ?? 'all'}
              options={DAY_GROUPS}
              onChange={(group) => update({ group })}
            />
          </ReportFilters>
          {data.rows.length === 0 ? (
            <EmptyState icon={ClipboardCheck} title="No days to show" />
          ) : (
            <>
              <Table busy={loading} minWidth="min-w-180">
                <TableHead>
                  <SortTh column="date" firstOrder="desc" {...sortProps}>
                    Date
                  </SortTh>
                  <SortTh column="name" {...sortProps}>
                    Person
                  </SortTh>
                  <SortTh column="state" {...sortProps}>
                    State
                  </SortTh>
                  <Th>Details</Th>
                  <Th>Source</Th>
                </TableHead>
                <TableBody>
                  {data.rows.map((row) => (
                    <Tr key={`${row.employee.id}-${row.date}`}>
                      <Td className="whitespace-nowrap">{formatDate(row.date)}</Td>
                      <Td>
                        <PersonCell employee={row.employee} />
                      </Td>
                      <Td>
                        <DayStateBadge state={row.state} />
                      </Td>
                      <Td className="text-ink-muted">
                        {row.report && (
                          <span>
                            Submitted {formatDateTime(row.report.submittedAt)}
                            {canOpen(row) && (
                              <>
                                {' · '}
                                <Link to={`/daily-updates/${row.report.id}`} className="text-primary hover:underline">
                                  Open report
                                </Link>
                              </>
                            )}
                          </span>
                        )}
                        {row.excuse && <span>{excuseLabel(row.excuse.reasonCode)}</span>}
                        {!row.report && !row.excuse && row.holidayName}
                      </Td>
                      <Td className="text-ink-muted">{row.saved ? 'Saved' : 'Live (not saved yet)'}</Td>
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
