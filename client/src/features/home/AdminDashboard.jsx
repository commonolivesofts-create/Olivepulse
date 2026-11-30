import {
  AlarmClock,
  CalendarCheck2,
  CheckCheck,
  Gauge,
  Hourglass,
  Inbox,
  ListTodo,
  Timer,
  UserCheck,
} from 'lucide-react';
import { AttentionStrip } from '../../components/ui/AttentionStrip.jsx';
import { DashboardHero } from '../../components/ui/DashboardHero.jsx';
import { KpiCard, KpiGrid } from '../../components/ui/KpiCard.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { StackedBar } from '../../components/ui/StackedBar.jsx';
import { useAuth } from '../auth/authContext.js';
import { EntitySwitcher } from '../hrms/EntitySwitcher.jsx';
import { useActiveEntity } from '../hrms/useActiveEntity.js';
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
import { ComingUp, NeedsAttention, TodayCounts } from './HrToday.jsx';
import { useHomeData } from './homeData.js';
import { custom, useDashboard } from './useDashboard.js';
import { useHrToday } from './useHrToday.js';

/*
 * Admin workspace dashboards (Stage 18D, Aurora Glass in 18E). Both follow the same order — the most important first:
 *   1. the hero: live clock, greeting, one headline from real numbers, small stats and the main percentage ring,
 *   2. "Needs your attention": counts that wait for someone, most urgent first,
 *   3. the four KPI cards of the workspace, with trend sparklines and change chips,
 *   4. the main view: the work behind the numbers (wide) and what is coming (narrow),
 *   5. trends, teams, people and system lower down.
 * Real data only (D-11), every number links to the list it counts; a KPI without data is left out.
 */

const dateLabel = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
const dayLabel = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
const weekday = new Intl.DateTimeFormat(undefined, { weekday: 'narrow' });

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
const parseDate = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
};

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

// ---------------------------------------------------------------- Attendance & HR

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const workedOn = (t) => t.present + t.halfDay;

/**
 * Attendance & HR for the chosen entity: the hero (at work of active; ring = presence %), attention (critical
 * alerts, your approvals, absent, missing punches, late, days to review), then live presence, punctuality (both with
 * 14-day sparklines), pending approvals and overtime waiting for you (or missing punches), then the attention list
 * and the 14-day chart beside today's counts and what is coming up.
 * @param {{ actions?: import('react').ReactNode }} props
 */
export function HrDashboard({ actions }) {
  const g = useGreeting();
  const { context, entityId, setEntityId } = useActiveEntity();
  const hr = useHrToday(entityId);
  const d = hr.dashboard.data;
  const approvals = hr.approvals.data ?? [];
  const openAlerts = (hr.alerts.data ?? []).filter((a) => a.status === 'OPEN');
  const critical = openAlerts.filter((a) => a.severity === 'CRITICAL').length;
  const loading = hr.dashboard.loading || hr.alerts.loading || hr.approvals.loading;

  const attention = [
    hr.canAlerts && { key: 'critical', count: critical, label: 'Critical alerts', tone: 'danger', to: '/hrms/alerts' },
    hr.canApprove && {
      key: 'mine',
      count: approvals.length,
      label: `${approvals.length === 1 ? 'Request waits' : 'Requests wait'} for your decision`,
      tone: 'warning',
      to: '/hrms/approvals',
    },
    d && { key: 'absent', count: d.today.absent, label: 'Absent today', tone: 'danger', to: '/hrms/attendance' },
    d && {
      key: 'missing',
      count: d.today.missingPunch,
      label: 'Missing punches today',
      tone: 'warning',
      to: '/hrms/attendance',
    },
    d && { key: 'late', count: d.today.late, label: 'Came in late today', tone: 'warning', to: '/hrms/attendance' },
    d && {
      key: 'review',
      count: d.today.pendingReview,
      label: 'Days waiting for review',
      tone: 'info',
      to: '/hrms/attendance',
    },
    hr.canAlerts && {
      key: 'alerts',
      count: openAlerts.length - critical,
      label: 'Other open alerts',
      tone: 'info',
      to: '/hrms/alerts',
    },
  ].filter(Boolean);

  const worked = d ? workedOn(d.today) : 0;
  const punctuality = worked > 0 ? Math.max(0, Math.round(((worked - d.today.late) / worked) * 100)) : null;
  const presence = d?.people.active ? Math.round((worked / d.people.active) * 100) : null;
  const waiting = d ? d.waiting.requests + d.waiting.leave : 0;
  const overtime = approvals.filter((a) => a.type?.kind === 'OVERTIME').length;
  const trend = d?.trend ?? [];

  let headline = null;
  if (d && d.people.active === 0) headline = 'Nobody you look after is assigned to this entity yet.';
  else if (d) {
    headline = `${worked} of ${d.people.active} people are at work today · ${d.today.late} late · ${d.today.absent} absent.`;
  }

  return (
    <div className="flex flex-col gap-6">
      <DashboardHero
        eyebrow={g.eyebrow}
        title={g.title}
        subtitle={[g.subtitle, d?.entity.name].filter(Boolean).join(' · ')}
        headline={headline}
        stats={
          d
            ? [
                { label: 'On leave', value: d.today.onLeave },
                { label: 'Requests open', value: waiting },
                { label: 'Holidays in 30 days', value: d.holidays.length },
              ]
            : []
        }
        ring={d ? { value: presence, label: 'at work today' } : undefined}
        actions={
          <>
            {actions}
            <EntitySwitcher context={context} entityId={entityId} onChange={setEntityId} />
          </>
        }
      />

      <AttentionStrip items={attention} loading={loading} />

      {hr.dashboard.loading && !d && <KpiSkeletons />}
      {d && (
        <KpiGrid>
          <KpiCard
            label="Live presence"
            value={worked}
            suffix={` / ${d.people.active}`}
            icon={UserCheck}
            to="/hrms/attendance"
            series={trend.map(workedOn)}
          >
            <PresenceBar today={d.today} worked={worked} active={d.people.active} />
          </KpiCard>
          <KpiCard
            label="Punctuality today"
            value={punctuality}
            suffix="%"
            icon={CalendarCheck2}
            to="/hrms/attendance"
            hint={worked > 0 ? `${plural(d.today.late, 'late arrival')} of ${worked} at work` : 'Nobody at work yet'}
            series={trend.map((t) =>
              workedOn(t) > 0 ? Math.max(0, Math.round(((workedOn(t) - t.late) / workedOn(t)) * 100)) : null,
            )}
          />
          <KpiCard
            label="Pending approvals"
            value={waiting}
            tone="warning"
            icon={Inbox}
            to={hr.canApprove ? '/hrms/approvals' : '/hrms/attendance'}
            hint={`${d.waiting.requests} requests · ${d.waiting.leave} leave${
              hr.canApprove ? ` · ${approvals.length} for you` : ''
            }`}
          />
          {hr.canApprove ? (
            <KpiCard
              label="Overtime to approve"
              value={overtime}
              tone="warning"
              icon={Hourglass}
              to="/hrms/approvals"
              hint="Overtime requests waiting for your decision"
            />
          ) : (
            <KpiCard
              label="Missing punches"
              value={d.today.missingPunch}
              tone="warning"
              icon={Hourglass}
              to="/hrms/attendance"
              hint="Fix them before the month is approved"
            />
          )}
        </KpiGrid>
      )}

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex min-w-0 flex-col gap-3">
          <NeedsAttention hr={hr} />
          {trend.length > 0 && <AttendanceTrendCard trend={trend} active={d.people.active} />}
        </div>
        <div className="flex min-w-0 flex-col gap-3">
          <TodayCounts hr={hr} />
          <ComingUp hr={hr} />
        </div>
      </div>
    </div>
  );
}

/**
 * The last 14 days as stacked columns: on time, late, absent, on leave. Columns rise in one after another; each
 * day's numbers are in its tooltip and in a visually hidden table for screen readers.
 */
function AttendanceTrendCard({ trend, active }) {
  const top = Math.max(1, active, ...trend.map((t) => workedOn(t) + t.absent + t.onLeave));
  const parts = (t) => [
    { key: 'ontime', value: Math.max(0, workedOn(t) - t.late), color: 'bg-success' },
    { key: 'late', value: t.late, color: 'bg-warning' },
    { key: 'absent', value: t.absent, color: 'bg-danger' },
    { key: 'leave', value: t.onLeave, color: 'bg-info' },
  ];
  return (
    <Pane title="Last 14 days" description="On time, late, absent and on leave per day" icon={CalendarCheck2}>
      <div className="flex h-36 items-end gap-1.5" aria-hidden="true">
        {trend.map((t, i) => {
          const date = parseDate(t.date);
          return (
            <div key={t.date} className="flex h-full min-w-0 flex-1 flex-col items-center gap-1">
              <div
                className="bar-rise flex w-full max-w-7 flex-1 flex-col-reverse overflow-hidden rounded-md bg-surface-alt"
                style={{ animationDelay: `${i * 40}ms` }}
                title={`${dayLabel.format(date)}: ${workedOn(t)} at work, ${t.late} late, ${t.absent} absent, ${t.onLeave} on leave`}
              >
                {parts(t).map((p) =>
                  p.value > 0 ? (
                    <span key={p.key} className={p.color} style={{ height: `${(p.value / top) * 100}%` }} />
                  ) : null,
                )}
              </div>
              <span className={`text-overline ${i === trend.length - 1 ? 'font-bold text-ink' : 'text-ink-muted'}`}>
                {weekday.format(date)}
              </span>
            </div>
          );
        })}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-caption text-ink-muted" aria-hidden="true">
        {[
          ['bg-success', 'On time'],
          ['bg-warning', 'Late'],
          ['bg-danger', 'Absent'],
          ['bg-info', 'On leave'],
        ].map(([color, label]) => (
          <li key={label} className="flex items-center gap-1.5">
            <span className={`size-2 rounded-sm ${color}`} />
            {label}
          </li>
        ))}
      </ul>
      <table className="sr-only">
        <caption>Attendance, last 14 days</caption>
        <thead>
          <tr>
            <th>Date</th>
            <th>At work</th>
            <th>Late</th>
            <th>Absent</th>
            <th>On leave</th>
          </tr>
        </thead>
        <tbody>
          {trend.map((t) => (
            <tr key={t.date}>
              <td>{dayLabel.format(parseDate(t.date))}</td>
              <td>{workedOn(t)}</td>
              <td>{t.late}</td>
              <td>{t.absent}</td>
              <td>{t.onLeave}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Pane>
  );
}

/**
 * At work on time / late / absent / on leave as one thin bar with a legend (the numbers are written, the bar only
 * decorates). "At work" is present plus half day, the same base as punctuality.
 */
function PresenceBar({ today, worked, active }) {
  const parts = [
    { key: 'ontime', label: 'On time', value: Math.max(0, worked - today.late), dot: 'bg-success' },
    { key: 'late', label: 'Late', value: today.late, dot: 'bg-warning' },
    { key: 'absent', label: 'Absent', value: today.absent, dot: 'bg-danger' },
    { key: 'leave', label: 'On leave', value: today.onLeave, dot: 'bg-info' },
  ];
  const total = Math.max(1, active);
  return (
    <div>
      <div className="flex h-1.5 gap-px overflow-hidden rounded-full bg-surface-alt" aria-hidden="true">
        {parts.map((p) =>
          p.value > 0 ? (
            <span key={p.key} className={`${p.dot} h-full`} style={{ width: `${(p.value / total) * 100}%` }} />
          ) : null,
        )}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-caption text-ink-muted">
        {parts.map((p) => (
          <li key={p.key} className="flex items-center gap-1">
            <span aria-hidden="true" className={`size-1.5 rounded-full ${p.dot}`} />
            {p.label} <span className="font-mono font-semibold text-ink">{p.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
