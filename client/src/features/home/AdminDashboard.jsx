import { AlarmClock, CheckCheck, Gauge, ListTodo, Timer } from '../../components/ui/symbols.jsx';
import { AttentionStrip } from '../../components/ui/AttentionStrip.jsx';
import { DashboardHero } from '../../components/ui/DashboardHero.jsx';
import { KpiCard, KpiGrid } from '../../components/ui/KpiCard.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { StackedBar } from '../../components/ui/StackedBar.jsx';
import { useAuth } from '../auth/authContext.js';
import { Board, Pane } from './Board.jsx';
import {
  HealthCard,
  PeopleCards,
  ProjectsCard,
  PulseCard,
  TeamTasksCards,
  TeamTodayCard,
  TeamsCard,
  UrgentCard,
} from './HomeSections.jsx';
import { useHomeData } from './homeData.js';
import { custom, useDashboard } from './useDashboard.js';

/*
 * Task Operations admin dashboard (Stage 18D, Aurora Glass in 18E); the Attendance & HR one is HrCommandCenter.jsx.
 * Order — the most important first:
 *   1. the hero: live clock, greeting, one headline from real numbers, small stats and the main percentage ring,
 *   2. "Needs your attention": counts that wait for someone, most urgent first,
 *   3. the four KPI cards of the workspace, with trend sparklines and change chips,
 *   4. the main view: the work behind the numbers (wide) and what is coming (narrow),
 *   5. trends, teams, people and system lower down.
 * Real data only (D-11), every number links to the list it counts; a KPI without data is left out.
 */

const dateLabel = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

function greeting(hour) {
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

/** Greeting, role line and date shared by the heroes (and the plain header of the employee home). */
function useGreeting() {
  const { role, employee } = useAuth().me;
  const now = new Date();
  return {
    eyebrow: dateLabel.format(now),
    title: `${greeting(now.getHours())}, ${employee.displayName.split(' ')[0]}`,
    subtitle: [role.name, employee.jobTitle, employee.employeeCode].filter(Boolean).join(' · '),
  };
}

/** A plain page title with the greeting (employee home until Stage 18F). */
export function Greeting({ actions }) {
  const g = useGreeting();
  return <PageHeader eyebrow={g.eyebrow} title={g.title} description={g.subtitle} actions={actions} />;
}

/** Percentage change, rounded; null when there is nothing to compare with. */
const changePct = (now, before) => (before ? Math.round(((now - before) / before) * 100) : null);

function KpiSkeletons() {
  return (
    <KpiGrid>
      {[0, 1, 2, 3].map((i) => (
        <Skeleton key={i} className="h-[150px] rounded-xl" />
      ))}
    </KpiGrid>
  );
}

// ---------------------------------------------------------------- Task Operations

/**
 * Task Operations: the hero (completed this week, overdue, open; ring = daily updates this week), attention
 * (overdue, blocked, missing daily updates, in review), then completion velocity, overdue bottlenecks, workload per
 * person and average resolution time, then the most urgent tasks and open work beside the team's day and projects.
 * @param {{ actions?: import('react').ReactNode }} props
 */
export function TasksDashboard({ actions }) {
  const { me, hasPermission } = useAuth();
  const g = useGreeting();
  const canTeamDaily = hasPermission('daily_reports.view_compliance');
  const canTasks = hasPermission('tasks.view');
  const canHealth = hasPermission('system.view_status');
  const seesAll = me.role.dataScope === 'ALL';
  const showEmployees = hasPermission('employees.view') && me.role.dataScope !== 'SELF';
  const { data, loading } = useDashboard();
  const team = useHomeData('team', canTeamDaily);
  const employees = useHomeData('employees', showEmployees);

  const ready = data?.setup;
  const tasks = ready ? data.tasks : null;
  const week = ready ? data.thisWeek : null;
  const prev = ready ? data.trends.at(-2) : null;
  const blocked = tasks?.byStatus.BLOCKED ?? 0;
  const teamWeek = team.data?.setup ? team.data.week : null;
  const active = seesAll ? employees.data?.counts?.active : null;
  const resolution = tasks?.resolution;

  const attention = [
    tasks && {
      key: 'overdue',
      count: tasks.overdue,
      label: 'Overdue tasks',
      tone: 'danger',
      to: '/reports/tasks?due=overdue&when=any',
    },
    tasks && {
      key: 'blocked',
      count: blocked,
      label: 'Blocked tasks',
      tone: 'warning',
      to: '/reports/tasks?status=BLOCKED&when=any',
    },
    teamWeek && {
      key: 'daily',
      count: teamWeek.missing,
      label: 'Daily updates missing this week',
      tone: 'warning',
      to: `/daily-updates/team/period?from=${teamWeek.from}&to=${teamWeek.to}`,
    },
    tasks && {
      key: 'review',
      count: tasks.byStatus.IN_REVIEW ?? 0,
      label: 'Tasks waiting for review',
      tone: 'info',
      to: '/reports/tasks?status=IN_REVIEW&when=any',
    },
  ].filter(Boolean);

  const velocity = week ? changePct(week.completed, prev?.completed) : null;
  const hasResolution = resolution?.avgHours !== null && resolution?.avgHours !== undefined;
  const resolutionChange =
    hasResolution && resolution.priorAvgHours ? changePct(resolution.avgHours, resolution.priorAvgHours) : null;
  const inDays = hasResolution && resolution.avgHours >= 48;

  return (
    <div className="flex flex-col gap-6">
      <DashboardHero
        eyebrow={g.eyebrow}
        title={g.title}
        subtitle={g.subtitle}
        actions={actions}
        headline={
          ready
            ? `${week.completed} ${week.completed === 1 ? 'task' : 'tasks'} completed this week${
                tasks ? ` · ${tasks.overdue} overdue · ${tasks.open} open` : ''
              }.`
            : null
        }
        stats={
          ready
            ? [
                { label: 'This week', value: `${week.from.slice(5)} → ${week.to.slice(5)}` },
                ...(tasks ? [{ label: 'In review', value: tasks.byStatus.IN_REVIEW ?? 0 }] : []),
                { label: 'Active projects', value: data.projects.total },
              ]
            : []
        }
        ring={ready ? { value: week.rate, label: 'daily updates this week' } : undefined}
      />

      <AttentionStrip items={attention} loading={loading || team.loading} />

      {loading && !data && <KpiSkeletons />}
      {ready && (
        <KpiGrid>
          <KpiCard
            label="Completion velocity"
            value={week.completed}
            suffix=" done"
            icon={CheckCheck}
            to={`/reports/employees?${custom(week.from, week.to)}`}
            delta={velocity === null ? undefined : { value: velocity }}
            hint={velocity === null ? `${prev?.completed ?? 0} last week` : undefined}
            series={data.trends.map((w) => w.completed)}
          />
          {tasks && (
            <KpiCard
              label="Overdue bottlenecks"
              value={tasks.overdue}
              tone="danger"
              icon={AlarmClock}
              to="/reports/tasks?due=overdue&when=any"
              hint={`${blocked} blocked · ${tasks.open} open in all`}
            >
              <RatioBar part={tasks.overdue} whole={tasks.open} tone="bg-danger" label="of open work is overdue" />
            </KpiCard>
          )}
          {tasks && active > 0 && (
            <KpiCard
              label="Active workload"
              value={Math.round((tasks.open / active) * 10) / 10}
              suffix=" / person"
              icon={Gauge}
              to="/reports/tasks?status=open&when=any"
              hint={`${tasks.open} open tasks shared by ${active} active people`}
            />
          )}
          {hasResolution && (
            <KpiCard
              label="Avg. resolution time"
              value={inDays ? Math.round(resolution.avgHours / 2.4) / 10 : resolution.avgHours}
              suffix={inDays ? ' days' : ' h'}
              icon={Timer}
              to="/reports/tasks?status=COMPLETED&when=any"
              delta={
                resolutionChange === null
                  ? undefined
                  : { value: resolutionChange, goodWhen: 'down', label: `vs the ${resolution.days} days before` }
              }
              hint={`${resolution.completed} tasks completed in the last ${resolution.days} days`}
            />
          )}
        </KpiGrid>
      )}

      {ready && (
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div className="flex min-w-0 flex-col gap-3">
            {tasks && <UrgentCard />}
            {tasks && <OpenWorkCard tasks={tasks} />}
          </div>
          <div className="flex min-w-0 flex-col gap-3">
            {canTeamDaily && <TeamTodayCard />}
            <ProjectsCard />
          </div>
        </div>
      )}

      {ready && (
        <Board title="Trends" description="The last 8 weeks">
          <PulseCard />
        </Board>
      )}

      {ready && me.role.dataScope !== 'SELF' && (data.teams.length > 0 || canTasks) && (
        <Board title="Teams" description="Daily updates by team, approvals and team tasks">
          <TeamsCard />
          {canTasks && <TeamTasksCards />}
        </Board>
      )}

      {(showEmployees || canHealth) && (
        <Board title="People and system">
          {showEmployees && <PeopleCards showCounts={seesAll} />}
          {canHealth && <HealthCard />}
        </Board>
      )}
    </div>
  );
}

/** "12% of open work is overdue" as a thin bar (the sentence carries the number; the bar decorates). */
function RatioBar({ part, whole, tone, label }) {
  const pct = whole > 0 ? Math.round((part / whole) * 100) : 0;
  return (
    <div>
      <div className="h-1.5 overflow-hidden rounded-full bg-surface-alt" aria-hidden="true">
        <div className={`h-full rounded-full ${tone}`} style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-1.5 text-caption text-ink-muted">
        <span className="font-mono font-semibold text-ink">{pct}%</span> {label}
      </p>
    </div>
  );
}

/** Open tasks by status as one bar; each part links to its list. */
function OpenWorkCard({ tasks }) {
  return (
    <Pane title="Open work" description={`${tasks.open} open tasks by status`} icon={ListTodo}>
      <StackedBar
        label="Open tasks by status"
        items={[
          { key: 'TODO', label: 'To do', tone: 'neutral' },
          { key: 'IN_PROGRESS', label: 'Doing', tone: 'info' },
          { key: 'IN_REVIEW', label: 'Review', tone: 'violet' },
          { key: 'BLOCKED', label: 'Blocked', tone: 'danger' },
        ].map((s) => ({
          ...s,
          value: tasks.byStatus[s.key] ?? 0,
          to: `/reports/tasks?status=${s.key}&when=any`,
        }))}
      />
    </Pane>
  );
}
