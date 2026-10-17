import { useCallback } from 'react';
import { Link, useParams } from 'react-router';
import { Alert } from '../../components/ui/Alert.jsx';
import { BackLink } from '../../components/ui/BackLink.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { StatGrid } from '../../components/ui/StatGrid.jsx';
import { Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDate, formatDateTime } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import { DayStateBadge } from './DailyReportParts.jsx';
import { dayOffLabel, excuseLabel } from './dailyReportLabels.js';
import { fetchPersonDays } from './dailyReportsApi.js';

const weekday = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
const weekdayOf = (date) => {
  const [y, m, d] = date.split('-').map(Number);
  return weekday.format(new Date(y, m - 1, d));
};

/** /daily-updates/people/:employeeId — the last 30 days of someone you oversee (D-53). Drafts are not shown. */
export function PersonDaysPage() {
  const { employeeId } = useParams();
  const { hasPermission } = useAuth();
  const load = useCallback((signal) => fetchPersonDays(employeeId, {}, signal), [employeeId]);
  const { data, error, loading } = useApiData(load);
  useDocumentTitle(data?.employee ? `Daily updates · ${data.employee.displayName}` : 'Daily updates');

  if (loading && !data) return <Spinner />;
  if (error) {
    return (
      <>
        <BackLink to="/daily-updates/team">Team</BackLink>
        <Alert tone="error" title={error.status === 404 ? 'Person not found' : 'Could not load the days'}>
          {error.status === 404 ? 'This person does not exist or is not in your team.' : error.message}
        </Alert>
      </>
    );
  }
  if (!data.setup) return <Alert tone="info">Daily reporting is not set up yet.</Alert>;

  const days = data.days.filter((day) => day.state !== 'BEFORE_START');
  return (
    <>
      <BackLink to="/daily-updates/team">Team</BackLink>
      <PageHeader
        title={data.employee.displayName}
        description={`${data.employee.jobTitle || data.employee.employeeCode}${data.employee.manager ? ` · reports to ${data.employee.manager.displayName}` : ''}`}
      />
      <div className="flex flex-col gap-4">
        <Panel
          title="Last 30 days"
          description={data.required ? 'Required to report on working days.' : 'Reporting is optional for this person.'}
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
              <Th>
                <span className="sr-only">Actions</span>
              </Th>
            </TableHead>
            <TableBody>
              {days.map((day) => (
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
                      : day.report
                        ? `Submitted ${formatDateTime(day.report.submittedAt)}`
                        : (dayOffLabel(day) ?? '')}
                  </Td>
                  <Td>
                    {day.report && hasPermission('daily_reports.view') && (
                      <Link to={`/daily-updates/${day.report.id}`} className="font-medium text-primary hover:underline">
                        Read report
                      </Link>
                    )}
                  </Td>
                </Tr>
              ))}
            </TableBody>
          </Table>
        </Panel>
      </div>
    </>
  );
}
