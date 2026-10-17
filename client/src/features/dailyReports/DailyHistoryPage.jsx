import { Link } from 'react-router';
import { Alert } from '../../components/ui/Alert.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { StatGrid } from '../../components/ui/StatGrid.jsx';
import { Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDate, formatDateTime } from '../../utils/format.js';
import { DailyUpdatesTabs, DayStateBadge } from './DailyReportParts.jsx';
import { dayOffLabel, excuseLabel } from './dailyReportLabels.js';
import { fetchMyDays } from './dailyReportsApi.js';

const loadDays = (signal) => fetchMyDays({}, signal);
const weekday = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
const weekdayOf = (date) => {
  const [y, m, d] = date.split('-').map(Number);
  return weekday.format(new Date(y, m - 1, d));
};

/** My last 30 days with their state (DAY-007): submitted, late, missing, excused, days off. */
export function DailyHistoryPage() {
  useDocumentTitle('My daily updates');
  const { data, error, loading } = useApiData(loadDays);

  return (
    <>
      <PageHeader title="Daily updates" />
      <DailyUpdatesTabs />
      {loading && !data && <Spinner />}
      {error && <Alert tone="error">{error.message}</Alert>}
      {data && !data.setup && <Alert tone="info">Daily reporting is not set up yet.</Alert>}
      {data?.setup && (
        <div className="flex flex-col gap-4">
          <Panel
            title="Last 30 days"
            description={
              data.required ? 'You are required to report on working days.' : 'Reporting is optional for you.'
            }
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
            <Table stack minWidth="min-w-140">
              <TableHead>
                <Th>Day</Th>
                <Th>State</Th>
                <Th>Details</Th>
                <Th>Action</Th>
              </TableHead>
              <TableBody>
                {data.days
                  .filter((day) => day.state !== 'BEFORE_START') // days before you joined are not interesting
                  .map((day) => (
                    <Tr key={day.date}>
                      <Td className="whitespace-nowrap">
                        <span className="font-medium text-ink">{formatDate(day.date)}</span>
                        <span className="ml-2 text-small text-ink-muted">{weekdayOf(day.date)}</span>
                      </Td>
                      <Td>
                        <DayStateBadge state={day.state} />
                      </Td>
                      <Td className="text-small text-ink-muted">
                        {day.excuse
                          ? `${excuseLabel(day.excuse.reasonCode)}${day.excuse.note ? ` · ${day.excuse.note}` : ''}`
                          : day.report?.submittedAt
                            ? `Submitted ${formatDateTime(day.report.submittedAt)}`
                            : day.report
                              ? 'Draft saved'
                              : (dayOffLabel(day) ?? '')}
                      </Td>
                      <Td>
                        {day.state !== 'BEFORE_START' && (
                          <Link
                            to={day.date === data.today ? '/daily-updates/today' : `/daily-updates/day/${day.date}`}
                            className="font-medium text-primary hover:underline"
                          >
                            {day.report?.status === 'SUBMITTED'
                              ? 'Open'
                              : day.report
                                ? 'Continue'
                                : day.expected
                                  ? 'Write report'
                                  : 'Write anyway'}
                          </Link>
                        )}
                      </Td>
                    </Tr>
                  ))}
              </TableBody>
            </Table>
          </Panel>
        </div>
      )}
    </>
  );
}
