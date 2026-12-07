import { Link } from 'react-router';
import {
  Activity,
  ArrowRight,
  CircleCheck,
  ClipboardCheck,
  Cog,
  FolderKanban,
  KeyRound,
  ListChecks,
  Mail,
  MonitorSmartphone,
  Siren,
  UserCheck,
  Users,
  UsersRound,
  Waves,
} from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { ComboChart } from '../../components/ui/ComboChart.jsx';
import { LinkButton } from '../../components/ui/LinkButton.jsx';
import { PersonList } from '../../components/ui/PersonList.jsx';
import { ProgressBar } from '../../components/ui/ProgressBar.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { Pane } from './Board.jsx';
import { StatGrid } from '../../components/ui/StatGrid.jsx';
import { CountLink, Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { StatusRow } from '../../components/StatusRow.jsx';
import { useCountUp } from '../../hooks/useCountUp.js';
import { countLabel, formatDateTime } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import { PriorityBadge } from '../projects/ProjectBadges.jsx';
import { rateLabel } from '../reports/reportLabels.js';
import { OverdueBadge, TaskStatusBadge } from '../tasks/TaskBadges.jsx';
import { formatDue } from '../tasks/taskLabels.js';
import { useHomeData } from './homeData.js';
import { custom, useDashboard } from './useDashboard.js';

const shortDate = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
const weekLabel = (from) => {
  const [y, m, d] = from.split('-').map(Number);
  return shortDate.format(new Date(y, m - 1, d));
};

/** A quiet "see all" link for a card header. */
function MoreLink({ to, children }) {
  return (
    <Link
      to={to}
      className="group inline-flex items-center gap-1 rounded-sm text-small font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    >
      {children}
      <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
    </Link>
  );
}

/** A pane-shaped loading placeholder, at a pane's usual height so the board never jumps. */
function PaneSkeleton() {
  return (
    <div role="status" aria-label="Loading…" className="glass flex min-h-56 rounded-2xl flex-col gap-3 p-4">
      <Skeleton className="h-5 w-36" />
      <Skeleton className="h-8 w-20" />
      <Skeleton className="h-3.5 w-full" />
      <Skeleton className="h-3.5 w-2/3" />
    </div>
  );
}

/** Loading, error or the pane itself. */
function Load({ state, label, children }) {
  if (state.loading && !state.data) return <PaneSkeleton />;
  if (state.error) return <Alert tone="error">Could not load {label}.</Alert>;
  return children(state.data);
}

// ---------- Team pulse + team today ----------

export function PulseCard({ className = '' }) {
  const { data } = useDashboard();
  if (!data?.setup) return <PaneSkeleton />;
  return (
    <Pane
      title="Team pulse"
      description="Daily updates filed (line) and tasks completed (bars), the last 8 weeks"
      icon={Waves}
      className={`h-full ${className}`}
      actions={
        <ul className="flex items-center gap-3 text-caption text-ink-muted" aria-label="Chart key">
          <li className="flex items-center gap-1.5">
            <span className="op-key-line" aria-hidden="true" />
            Updates filed %
          </li>
          <li className="flex items-center gap-1.5">
            <span className="op-key-bar" aria-hidden="true" />
            Completed
          </li>
        </ul>
      }
    >
      <ComboChart
        lineName="Daily updates filed"
        barName="Tasks completed"
        items={data.trends.map((w) => ({
          key: w.from,
          label: weekLabel(w.from),
          line: w.rate,
          bar: w.completed,
          lineTo: `/reports/daily-compliance?${custom(w.from, w.to)}`,
          barTo: `/reports/employees?${custom(w.from, w.to)}`,
        }))}
      />
    </Pane>
  );
}

/** "Team today": how many of the people this person oversees have filed today, as a filling ring. */
export function TeamTodayCard({ className = '' }) {
  const state = useHomeData('team');
  return (
    <Load state={state} label="team daily updates">
      {(data) => {
        if (!data.setup) return null;
        const t = data.todaySummary;
        return (
          <Pane
            title="Team today"
            description={`${t.people} ${t.people === 1 ? 'person' : 'people'} you oversee`}
            icon={UsersRound}
            className={`h-full ${className}`}
            actions={<MoreLink to="/daily-updates/team">Monitor</MoreLink>}
          >
            <TeamRing submitted={t.submitted} people={t.people} />
            <StatGrid
              columns={3}
              items={[
                { label: 'Submitted', value: t.submitted, to: '/daily-updates/team?state=SUBMITTED' },
                { label: 'Still due', value: t.due, to: '/daily-updates/team?state=DUE' },
                { label: 'Missing', value: t.missing, to: '/daily-updates/team?state=MISSING', tone: 'danger' },
              ]}
            />
            <Link
              to={`/daily-updates/team/period?from=${data.week.from}&to=${data.week.to}`}
              className="mt-3 flex items-center justify-between rounded-xl bg-surface-alt px-3 py-2 text-small hover:bg-line focus-visible:outline-2 focus-visible:outline-primary"
            >
              <span className="text-ink-muted">Missing, last 7 days</span>
              <span className={`font-mono font-semibold ${data.week.missing ? 'text-danger-text' : 'text-ink'}`}>
                {data.week.missing}
              </span>
            </Link>
          </Pane>
        );
      }}
    </Load>
  );
}

function TeamRing({ submitted, people }) {
  const shown = useCountUp(submitted);
  const pct = people ? submitted / people : 0;
  const r = 52;
  const c = 2 * Math.PI * r;
  return (
    <div className="mb-4 flex items-center justify-center gap-5">
      <div className="relative size-32">
        <svg viewBox="0 0 120 120" className="size-full -rotate-90" aria-hidden="true">
          <circle cx="60" cy="60" r={r} fill="none" strokeWidth="10" className="op-arc-track" />
          <circle
            cx="60"
            cy="60"
            r={r}
            fill="none"
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={c * (1 - pct)}
            className="op-mini-arc"
            style={{ '--op-arc-full': c }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-mono text-[26px] leading-none font-semibold text-ink tabular-nums" aria-hidden="true">
            {Math.round(shown ?? 0)}
            <span className="text-[15px] text-ink-muted">/{people}</span>
          </span>
          <span className="mt-1 text-caption text-ink-muted">filed today</span>
          <span className="sr-only">
            {submitted} of {people} filed today
          </span>
        </div>
      </div>
    </div>
  );
}

// ---------- Work: my tasks, most urgent, projects ----------

export function MyWorkCard() {
  const state = useHomeData('tasks');
  return (
    <Load state={state} label="task information">
      {({ mine, nextDue }) => (
        <Pane
          title="My tasks"
          description="Assigned to you"
          icon={ListChecks}
          className="h-full"
          actions={<MoreLink to="/tasks/mine">All my tasks</MoreLink>}
        >
          <StatGrid
            items={[
              { label: 'Open', value: mine.open, to: '/tasks/mine' },
              { label: 'Overdue', value: mine.overdue, to: '/tasks/mine?due=overdue', tone: 'danger' },
              { label: 'Due in 7 days', value: mine.dueSoon, to: '/tasks/mine?due=next7', tone: 'warning' },
              { label: 'Blocked', value: mine.blocked, to: '/tasks/mine?status=BLOCKED', tone: 'danger' },
            ]}
          />
          <h3 className="mt-4 mb-1.5 font-mono text-overline tracking-wider text-ink-muted uppercase">Next due</h3>
          {nextDue.length === 0 ? (
            <p className="text-small text-ink-muted">No open tasks with a due date.</p>
          ) : (
            <ul className="divide-y divide-line">
              {nextDue.map((task) => (
                <li key={task.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 last:pb-0">
                  <Link
                    to={`/tasks/${task.id}`}
                    className="min-w-0 flex-1 truncate text-small font-medium text-ink hover:text-primary hover:underline"
                  >
                    {task.title}
                  </Link>
                  <span className="flex items-center gap-2 text-caption text-ink-muted">
                    <TaskStatusBadge status={task.status} />
                    {formatDue(task.dueAt)}
                    {task.overdue && <OverdueBadge />}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Pane>
      )}
    </Load>
  );
}

export function UrgentCard() {
  const { data } = useDashboard();
  if (!data?.setup) return <PaneSkeleton />;
  if (!data.tasks) return null;
  const { tasks } = data;
  return (
    <Pane
      title="Most urgent"
      description={tasks.overdue ? `${tasks.overdue} overdue, most urgent first` : 'Overdue tasks you can see'}
      icon={Siren}
      className="h-full"
      actions={tasks.overdue > 0 && <MoreLink to="/reports/tasks?due=overdue&when=any">All overdue</MoreLink>}
    >
      {tasks.urgent.length === 0 ? (
        <p className="flex items-center gap-2 rounded-xl bg-success-soft px-3.5 py-3 text-small font-medium text-success-text">
          <CircleCheck className="size-4" aria-hidden="true" />
          Nothing is overdue.
        </p>
      ) : (
        <ol className="op-timeline relative grid min-w-0 gap-0.5">
          {tasks.urgent.map((task, i) => (
            <li
              key={task.id}
              className="op-timeline-item relative min-w-0 pl-6"
              style={{ animationDelay: `${i * 60}ms` }}
            >
              <span className="op-timeline-dot" aria-hidden="true" />
              <Link
                to={`/tasks/${task.id}`}
                className="block rounded-lg px-2.5 py-1.5 transition-colors hover:bg-surface-alt focus-visible:outline-2 focus-visible:outline-primary"
              >
                <span className="block truncate text-small font-medium text-ink">{task.title}</span>
                <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-caption text-ink-muted">
                  <PriorityBadge value={task.priority} />
                  <span>{task.assignee.displayName}</span>
                  <span className="text-danger-text">due {formatDue(task.dueAt)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </Pane>
  );
}

export function ProjectsCard() {
  const { me } = useAuth();
  const { data } = useDashboard();
  if (!data?.setup) return <PaneSkeleton />;
  const { projects } = data;
  return (
    <Pane
      title={me.role.dataScope !== 'SELF' ? 'Projects' : 'Your projects'}
      description={`${projects.total} active · most overdue first`}
      icon={FolderKanban}
      className="h-full"
      actions={<MoreLink to="/reports/projects">Progress</MoreLink>}
    >
      {projects.top.length === 0 ? (
        <p className="text-small text-ink-muted">No active projects.</p>
      ) : (
        <ul className="-my-2 divide-y divide-line">
          {projects.top.map((row) => (
            <li key={row.project.id} className="py-2.5">
              <div className="flex items-baseline justify-between gap-3">
                <Link
                  to={`/projects/${row.project.id}`}
                  className="min-w-0 truncate text-small font-medium text-ink hover:text-primary hover:underline"
                >
                  {row.project.name}
                </Link>
                <span className="shrink-0 font-mono text-small font-semibold text-ink tabular-nums">
                  {rateLabel(row.completionPct)}
                </span>
              </div>
              <ProgressBar value={row.completionPct} className="mt-1.5 w-full" />
              <p className="mt-1 text-caption text-ink-muted tabular-nums">
                {row.completed} of {row.tasks} done
                {row.overdue > 0 && <span className="text-danger-text"> · {row.overdue} overdue</span>}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Pane>
  );
}

// ---------- Teams, team tasks, approvals, health ----------

export function TeamsCard({ className = '' }) {
  const { data } = useDashboard();
  if (!data?.setup) return <PaneSkeleton />;
  if (data.teams.length === 0) return null;
  const month = custom(data.month.from, data.month.to);
  return (
    <Pane
      title="Daily updates by team"
      description="This month · each team is a person and everyone below them"
      icon={UsersRound}
      bodyClassName=""
      className={`h-full ${className}`}
    >
      <Table minWidth="min-w-96" stack>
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
              <Td>
                <span className="flex items-center gap-2.5 tabular-nums">
                  <ProgressBar value={team.rate} className="w-16 sm:w-24" />
                  {rateLabel(team.rate)}
                </span>
              </Td>
            </Tr>
          ))}
        </TableBody>
      </Table>
    </Pane>
  );
}

/** "Waiting for your approval" (D-127): tasks created by Employees that wait for this person, oldest first. */
function ApprovalsPane({ approvals }) {
  if (!approvals || approvals.total === 0) return null;
  return (
    <Pane
      title="Waiting for your approval"
      description={`${approvals.total === 1 ? '1 task' : `${approvals.total} tasks`} created by Employees, oldest first`}
      icon={ClipboardCheck}
      className="h-full"
      actions={<MoreLink to="/tasks/approvals">Open the list</MoreLink>}
    >
      <ul className="divide-y divide-line">
        {approvals.items.map((task) => (
          <li key={task.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 first:pt-0 last:pb-0">
            <Link
              to={`/tasks/${task.id}`}
              className="min-w-0 flex-1 truncate text-small font-medium text-ink hover:text-primary hover:underline"
            >
              {task.title}
            </Link>
            <span className="text-caption text-ink-muted">
              {task.assignee?.displayName} · {formatDateTime(task.createdAt)}
            </span>
          </li>
        ))}
      </ul>
    </Pane>
  );
}

/**
 * Stage 20: the approvals panel on its own, for the Task Operations dashboard (D-127). Shows nothing while loading or
 * when nothing waits; real data from the same home endpoint as before.
 */
export function WaitingForApproval() {
  const state = useHomeData('tasks');
  if (!state.data?.approvals?.total) return null;
  return (
    <section aria-label="Waiting for your approval">
      <ApprovalsPane approvals={state.data.approvals} />
    </section>
  );
}

/** Team tasks and, when something waits for this person's decision, the approvals list (D-43, D-127). */
export function TeamTasksCards() {
  const state = useHomeData('tasks');
  return (
    <Load state={state} label="task information">
      {({ team, approvals }) => (
        <>
          <ApprovalsPane approvals={approvals} />
          {team && (
            <Pane
              title="Team tasks"
              description="Assigned to people who report to you"
              icon={UsersRound}
              className="h-full"
              actions={<MoreLink to="/tasks/team">Team tasks</MoreLink>}
            >
              <StatGrid
                items={[
                  { label: 'Open', value: team.open, to: '/tasks/team' },
                  { label: 'Overdue', value: team.overdue, to: '/tasks/team?due=overdue', tone: 'danger' },
                  { label: 'Blocked', value: team.blocked, to: '/tasks/team?status=BLOCKED', tone: 'danger' },
                  { label: 'In review', value: team.inReview, to: '/tasks/team?status=IN_REVIEW', tone: 'warning' },
                ]}
              />
            </Pane>
          )}
        </>
      )}
    </Load>
  );
}

/** Admin: is the background worker running and is email working? Same data as System status. */
export function HealthCard() {
  const worker = useHomeData('worker');
  const email = useHomeData('email');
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
    <Pane
      title="System health"
      icon={Activity}
      bodyClassName=""
      className="h-full"
      actions={<MoreLink to="/system/status">System status</MoreLink>}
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
    </Pane>
  );
}

// ---------- People ----------

export function PeopleCards({ showCounts }) {
  const state = useHomeData('employees');
  return (
    <Load state={state} label="employee information">
      {(data) => (
        <>
          {showCounts && (
            <Pane title="Employees" description="Everyone in your scope" icon={Users} className="h-full">
              <StatGrid
                items={[
                  { label: 'Active', value: data.counts.active, to: '/employees' },
                  {
                    label: 'Awaiting activation',
                    value: data.counts.awaitingActivation,
                    to: '/employees?account=INVITED',
                  },
                  { label: 'Without a manager', value: data.counts.withoutManager, to: '/employees?noManager=true' },
                ]}
              />
            </Pane>
          )}
          <Pane
            title="Your direct reports"
            description={countLabel(data.directReports.length, 'person', 'people')}
            icon={UserCheck}
            className="h-full"
          >
            {data.directReports.length === 0 ? (
              <p className="text-small text-ink-muted">Nobody reports to you directly.</p>
            ) : (
              <PersonList
                people={data.directReports.map((person) => ({
                  id: person.id,
                  name: person.displayName,
                  to: `/employees/${person.id}`,
                  detail: person.jobTitle || person.employeeCode,
                }))}
              />
            )}
          </Pane>
        </>
      )}
    </Load>
  );
}
