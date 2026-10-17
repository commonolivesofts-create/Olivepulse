import { Link } from 'react-router';
import { CalendarCog, NotebookPen } from 'lucide-react';
import { Alert } from '../../components/ui/Alert.jsx';
import { LinkButton } from '../../components/ui/LinkButton.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { StatGrid } from '../../components/ui/StatGrid.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { formatDate, formatDateTime } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import { DayStateBadge } from '../dailyReports/DailyReportParts.jsx';
import { dayOffLabel } from '../dailyReports/dailyReportLabels.js';
import { fetchMyDays } from '../dailyReports/dailyReportsApi.js';

const loadDays = (signal) => fetchMyDays({}, signal);
const RECENT = 5;

/** The last few working days before today and their state (DSH-03: submission history), newest first. */
function RecentDays({ days, today }) {
  const recent = days
    .filter((d) => d.date < today && !['NON_WORKING', 'BEFORE_START'].includes(d.state))
    .slice(0, RECENT);
  if (recent.length === 0) return null;
  return (
    <div className="mt-4">
      <h3 className="mb-2 text-[13px] font-semibold text-ink">Recent days</h3>
      <ul className="divide-y divide-line">
        {recent.map((day) => (
          <li key={day.date} className="flex items-center justify-between gap-3 py-1.5 first:pt-0 last:pb-0">
            <Link to={`/daily-updates/day/${day.date}`} className="text-ink hover:text-primary hover:underline">
              {formatDate(day.date)}
            </Link>
            <DayStateBadge state={day.state} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** "Today's update" on the home page (DSH-03): today's state and the last 30 days, real data only (D-11). */
export function DailyUpdateWidget() {
  const { hasPermission } = useAuth();
  const { data, error, loading } = useApiData(loadDays);

  if (loading && !data) return <Spinner />;
  if (error) return <p className="text-danger-text">Could not load your daily updates.</p>;

  if (!data.setup) {
    return (
      <Panel title="Today's update" icon={NotebookPen}>
        {hasPermission('work_calendar.configure') ? (
          <Alert tone="warning" title="Daily reporting is not set up">
            <span className="flex flex-wrap items-center gap-3">
              Set the company time zone and working days to start.
              <LinkButton to="/admin/work-calendar" icon={CalendarCog}>
                Set up the work calendar
              </LinkButton>
            </span>
          </Alert>
        ) : (
          <p className="text-ink-muted">Daily reporting has not been set up yet.</p>
        )}
      </Panel>
    );
  }

  const today = data.days.find((d) => d.date === data.today);
  const submitted = today?.report?.status === 'SUBMITTED';
  return (
    <Panel
      title="Today's update"
      icon={NotebookPen}
      actions={
        <LinkButton to="/daily-updates/today" variant={submitted ? 'secondary' : 'primary'} icon={NotebookPen}>
          {submitted ? 'Open today' : today?.report ? 'Continue your report' : 'Write today’s report'}
        </LinkButton>
      }
    >
      {today && (
        <p className="mb-4 flex flex-wrap items-center gap-2 text-ink">
          <DayStateBadge state={today.state} />
          {submitted
            ? `Submitted ${formatDateTime(today.report.submittedAt)}`
            : (dayOffLabel(today) ?? (today.report ? 'Draft saved' : ''))}
        </p>
      )}
      <StatGrid
        items={[
          {
            label: 'Missing (last 30 days)',
            value: data.summary.missing,
            to: '/daily-updates/history',
            tone: 'danger',
          },
          { label: 'Late (last 30 days)', value: data.summary.late, to: '/daily-updates/history', tone: 'warning' },
        ]}
      />
      <RecentDays days={data.days} today={data.today} />
    </Panel>
  );
}
