import { Link } from 'react-router';
import {
  Activity,
  AlarmClock,
  BarChart3,
  CalendarRange,
  Cog,
  FolderKanban,
  ListTodo,
  Mail,
  UsersRound,
} from 'lucide-react';
import { Alert } from '../../components/ui/Alert.jsx';
import { LinkButton } from '../../components/ui/LinkButton.jsx';
import { ProgressBar } from '../../components/ui/ProgressBar.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { StatGrid } from '../../components/ui/StatGrid.jsx';
import { CountLink, Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { TrendBars } from '../../components/ui/TrendBars.jsx';
import { StatusRow } from '../../components/StatusRow.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { formatDate, formatDateTime } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import { fetchEmailStatus, fetchWorkerStatus } from '../notifications/notificationsApi.js';
import { PriorityBadge } from '../projects/ProjectBadges.jsx';
import { rateLabel } from '../reports/reportLabels.js';
import { formatDue, taskStatus } from '../tasks/taskLabels.js';
import { fetchDashboard } from './homeApi.js';

const loadDashboard = (signal) => fetchDashboard(signal);
const loadWorker = (signal) => fetchWorkerStatus(signal);
const loadEmail = (signal) => fetchEmailStatus(signal);
const custom = (from, to) => `period=custom&from=${from}&to=${to}`;
const shortDate = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
const weekLabel = (from) => {
  const [y, m, d] = from.split('-').map(Number);
  return shortDate.format(new Date(y, m - 1, d));
};

/**
 * The report-based dashboard blocks of the home page (spec 6.1, D-86). One request; every number links to the
 * report it was taken from, with the same filters, so the two always agree.
 */
export function DashboardWidgets() {
  const { me } = useAuth();
  const { data, error, loading } = useApiData(loadDashboard);
  if (loading && !data) return <Spinner />;
  if (error) return <Alert tone="error">Could not load the dashboard.</Alert>;
  if (!data.setup) return null; // "Daily reporting is not set up" is shown by Today's update
  const seesOthers = me.role.dataScope !== 'SELF';

  return (
    <>
      <ThisWeek data={data} seesOthers={seesOthers} />
      <Trends data={data} seesOthers={seesOthers} />
      {data.teams.length > 0 && <Teams data={data} />}
      {data.tasks && <WorkOverview tasks={data.tasks} />}
      <Projects projects={data.projects} seesOthers={seesOthers} />
    </>
  );
}

function ThisWeek({ data, seesOthers }) {
  const week = data.thisWeek;
  const range = custom(week.from, week.to);
  return (
    <Panel
      title="This week"
      description={`${formatDate(week.from)} – ${formatDate(week.to)}${seesOthers ? ' · you and the people you see' : ''}`}
      icon={CalendarRange}
    >
      <StatGrid
        items={[
          { label: 'Daily update compliance', value: rateLabel(week.rate), to: `/reports/daily-compliance?${range}` },
          { label: 'Tasks completed', value: week.completed, to: `/reports/employees?${range}` },
        ]}
      />
    </Panel>
  );
}

function Trends({ data, seesOthers }) {
  const bars = (pick, path) =>
    data.trends.map((week) => ({
      key: week.from,
      label: weekLabel(week.from),
      ...pick(week),
      to: `${path}?${custom(week.from, week.to)}`,
    }));
  return (
    <Panel
      title="Last 8 weeks"
      description={seesOthers ? 'You and the people you see, week by week' : 'Your weeks'}
      icon={BarChart3}
    >
      {/* The charts sit on the graph-paper texture, like the reference; this week is amber. */}
      <div className="flex flex-col gap-3">
        <div className="rounded-xl border border-line bg-app bg-grid p-3 sm:p-4">
          <h3 className="mb-2 font-mono text-overline tracking-wider text-ink-muted uppercase">
            Daily update compliance, %
          </h3>
          <TrendBars
            variant="line"
            label="Daily update compliance per week, in percent"
            labelPrefix="week of"
            max={100}
            items={bars((w) => ({ value: w.rate, display: rateLabel(w.rate) }), '/reports/daily-compliance')}
          />
        </div>
        <div className="rounded-xl border border-line bg-app bg-grid p-3 sm:p-4">
          <h3 className="mb-2 font-mono text-overline tracking-wider text-ink-muted uppercase">Tasks completed</h3>
          <TrendBars
            label="Tasks completed per week"
            labelPrefix="week of"
            items={bars((w) => ({ value: w.completed }), '/reports/employees')}
          />
        </div>
      </div>
    </Panel>
  );
}

function Teams({ data }) {
  const month = custom(data.month.from, data.month.to);
  return (
    <Panel
      title="Daily updates by team"
      description={`This month · each team is a person and everyone below them`}
      icon={UsersRound}
      bodyClassName=""
    >
      <Table minWidth="min-w-96">
        <TableHead>
          <Th>Team</Th>
          <Th>People</Th>
          <Th>Missing</Th>
          <Th>Compliance</Th>
        </TableHead>
        <TableBody>
          {data.teams.map((team) => (
            <Tr key={team.lead.id}>
              <Td>
                <Link
                  to={`/reports/daily-compliance?${month}&managerId=${team.lead.id}`}
                  className="font-medium text-ink hover:text-primary hover:underline"
                >
                  Team of {team.lead.displayName}
                </Link>
              </Td>
              <Td className="tabular-nums">{team.people}</Td>
              <Td>
                <CountLink
                  value={team.missing}
                  to={`/reports/daily-compliance/days?${month}&managerId=${team.lead.id}&group=missing`}
                  tone="danger"
                  label={`${team.missing} missing days in the team of ${team.lead.displayName}`}
                />
              </Td>
              <Td className="tabular-nums">{rateLabel(team.rate)}</Td>
            </Tr>
          ))}
        </TableBody>
      </Table>
    </Panel>
  );
}

const OPEN_STATUSES = ['TODO', 'IN_PROGRESS', 'BLOCKED', 'IN_REVIEW'];

function WorkOverview({ tasks }) {
  const byStatus = (status) => ({
    label: taskStatus(status).label,
    value: tasks.byStatus[status] ?? 0,
    to: `/reports/tasks?status=${status}&when=any`,
    tone: status === 'BLOCKED' ? 'danger' : 'default',
  });
  return (
    <Panel
      title="Work by status"
      description="Tasks you can see, as they are now"
      icon={ListTodo}
      actions={
        <LinkButton to="/reports/tasks?status=open&when=any" icon={ListTodo}>
          Open tasks
        </LinkButton>
      }
    >
      <StatGrid columns={4} items={OPEN_STATUSES.map(byStatus)} />
      <div className="mt-4 flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-small font-semibold text-ink">
          <AlarmClock className="size-4 text-danger-text" aria-hidden="true" />
          Most urgent overdue
        </h3>
        <CountLink
          value={tasks.overdue}
          to="/reports/tasks?due=overdue&when=any"
          tone="danger"
          label={`All ${tasks.overdue} overdue tasks`}
        />
      </div>
      {tasks.urgent.length === 0 ? (
        <p className="mt-2 text-ink-muted">Nothing is overdue.</p>
      ) : (
        <ul className="mt-2 divide-y divide-line">
          {tasks.urgent.map((task) => (
            <li key={task.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 first:pt-0 last:pb-0">
              <Link
                to={`/tasks/${task.id}`}
                className="min-w-0 flex-1 truncate font-medium text-ink hover:text-primary hover:underline"
              >
                {task.title}
              </Link>
              <span className="flex items-center gap-2 text-small text-ink-muted">
                <PriorityBadge value={task.priority} />
                {task.assignee.displayName} · due {formatDue(task.dueAt)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function Projects({ projects, seesOthers }) {
  return (
    <Panel
      title={seesOthers ? 'Projects' : 'Your projects'}
      description={`${projects.total} active ${projects.total === 1 ? 'project' : 'projects'}`}
      icon={FolderKanban}
      actions={
        <LinkButton to="/reports/projects" icon={FolderKanban}>
          Project progress
        </LinkButton>
      }
    >
      {projects.top.length === 0 ? (
        <p className="text-ink-muted">No active projects.</p>
      ) : (
        <ul className="divide-y divide-line">
          {projects.top.map((row) => (
            <li key={row.project.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 first:pt-0 last:pb-0">
              <Link
                to={`/projects/${row.project.id}`}
                className="min-w-0 flex-1 truncate font-medium text-ink hover:text-primary hover:underline"
              >
                {row.project.name}
              </Link>
              <span className="flex items-center gap-2.5 text-small text-ink-muted tabular-nums">
                <ProgressBar value={row.completionPct} />
                <span>
                  {rateLabel(row.completionPct)} done ({row.completed} of {row.tasks})
                  {row.overdue > 0 && <span className="text-danger-text"> · {row.overdue} overdue</span>}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/** Admin: is the background worker running and is email working? Same data as System status. */
export function HealthWidget() {
  const worker = useApiData(loadWorker);
  const email = useApiData(loadEmail);
  let workerStatus = 'checking';
  if (worker.error) workerStatus = 'unknown';
  else if (worker.data) workerStatus = worker.data.healthy ? 'up' : 'down';
  let emailStatus = 'checking';
  if (email.error) emailStatus = 'unknown';
  else if (email.data) emailStatus = email.data.status;
  const workerLabels = { up: 'Running', down: 'Not running' };
  const emailLabels = { up: 'Sending', down: 'Failing', unknown: 'No emails yet' };

  let workerDetail = 'No round yet — start it with npm run worker';
  if (worker.data?.lastRun) {
    const failed = worker.data.failedLast24h ? ` · ${worker.data.failedLast24h} failed in 24 h` : '';
    workerDetail = `Last round ${formatDateTime(worker.data.lastRun.at)}${failed}`;
  }
  const emailDetail = email.data?.failed24h
    ? `${email.data.failed24h} failed in the last 24 hours`
    : (email.data?.transport?.label ?? '');

  return (
    <Panel
      title="System health"
      icon={Activity}
      bodyClassName=""
      actions={
        <LinkButton to="/system/status" icon={Activity}>
          System status
        </LinkButton>
      }
    >
      <ul className="divide-y divide-line" aria-live="polite">
        <StatusRow
          icon={Cog}
          name="Background worker"
          description={workerDetail}
          status={workerStatus}
          label={workerLabels[workerStatus]}
        />
        <StatusRow
          icon={Mail}
          name="Email"
          description={emailDetail}
          status={emailStatus}
          label={email.data ? emailLabels[email.data.status] : undefined}
        />
      </ul>
    </Panel>
  );
}
