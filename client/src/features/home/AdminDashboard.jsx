import {
  AlarmClock,
  CalendarCheck2,
  CheckCheck,
  ClipboardCheck,
  Gauge,
  Hourglass,
  Inbox,
  ListTodo,
  UserCheck,
} from 'lucide-react';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { AttentionStrip } from '../../components/ui/AttentionStrip.jsx';
import { KpiCard, KpiGrid } from '../../components/ui/KpiCard.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { StackedBar } from '../../components/ui/StackedBar.jsx';
import { useAuth } from '../auth/authContext.js';
import { EntitySwitcher } from '../hrms/EntitySwitcher.jsx';
import { useActiveEntity } from '../hrms/useActiveEntity.js';
import { Board, Pane } from './Board.jsx';
import {
  PeopleCards,
  PulseCard,
  ProjectsCard,
  TeamTasksCards,
  TeamTodayCard,
  TeamsCard,
  UrgentCard,
  HealthCard,
} from './HomeSections.jsx';
import { ComingUp, NeedsAttention, TodayCounts } from './HrToday.jsx';
import { useHomeData } from './homeData.js';
import { custom, useDashboard } from './useDashboard.js';
import { useHrToday } from './useHrToday.js';

/*
 * Admin workspace dashboards (Stage 18D). Both follow the same order — the most important first:
 *   1. the greeting row (with the entity switcher in HR),
 *   2. "Needs your attention": counts that wait for someone, most urgent first,
 *   3. the four KPI cards of the workspace,
 *   4. the main view: the work behind the numbers (left, wide) and what is coming (right),
 *   5. trends, teams, people and system lower down.
 * Real data only (D-11), from requests the app already makes; every number links to the list it counts.
 * A KPI the data cannot give is left out instead of shown with an invented value.
 */

const dateLabel = new Intl.DateTimeFormat(undefined, {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

function greeting(hour) {
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

/** The page title: the greeting, your role and code. `actions` sit on the right. */
export function Greeting({ actions }) {
  const { role, employee } = useAuth().me;
  const now = new Date();
  return (
    <PageHeader
      eyebrow={dateLabel.format(now)}
      title={`${greeting(now.getHours())}, ${employee.displayName.split(' ')[0]}`}
      description={[role.name, employee.jobTitle, employee.employeeCode].filter(Boolean).join(' · ')}
      actions={actions}
    />
  );
}

/** "+12% vs last week" in green, red or grey. */
function Change({ now, before }) {
  if (!before) return <span>{before === 0 ? 'none last week' : 'no earlier week'}</span>;
  const pct = Math.round(((now - before) / before) * 100);
  let tone = 'text-ink-muted';
  if (pct > 0) tone = 'text-success-text';
  if (pct < 0) tone = 'text-danger-text';
  return (
    <span>
      <span className={`font-mono font-semibold ${tone}`}>
        {pct > 0 ? '+' : ''}
        {pct}%
      </span>{' '}
      vs last week ({before})
    </span>
  );
}

function KpiSkeletons() {
  return (
    <KpiGrid>
      {[0, 1, 2, 3].map((i) => (
        <Skeleton key={i} className="h-[118px] rounded-xl" />
      ))}
    </KpiGrid>
  );
}

// ---------------------------------------------------------------- Task Operations

/**
 * Task Operations: attention (overdue, blocked, in review, missing daily updates), then completion velocity,
 * overdue bottlenecks, workload per person and daily-update compliance, then the most urgent tasks and open work
 * beside the team's day and projects.
 * @param {{ actions?: import('react').ReactNode }} props
 */
export function TasksDashboard({ actions }) {
  const { me, hasPermission } = useAuth();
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

  return (
    <>
      <Greeting actions={actions} />
      <div className="flex flex-col gap-6">
        <AttentionStrip items={attention} loading={loading || team.loading} />

        {loading && !data && <KpiSkeletons />}
        {ready && (
          <KpiGrid>
            <KpiCard
              label="Completion velocity"
              value={week.completed}
              suffix=" tasks"
              icon={CheckCheck}
              to={`/reports/employees?${custom(week.from, week.to)}`}
              hint={<Change now={week.completed} before={prev?.completed} />}
            />
            {tasks && (
              <KpiCard
                label="Overdue bottlenecks"
                value={tasks.overdue}
                tone="danger"
                icon={AlarmClock}
                to="/reports/tasks?due=overdue&when=any"
                hint={`${blocked} blocked · ${tasks.open} open in all`}
              />
            )}
            {tasks && active > 0 && (
              <KpiCard
                label="Active workload"
                value={Math.round((tasks.open / active) * 10) / 10}
                suffix=" per person"
                icon={Gauge}
                to="/reports/tasks?status=open&when=any"
                hint={`${tasks.open} open tasks · ${active} active people`}
              />
            )}
            <KpiCard
              label="Daily updates this week"
              value={week.rate}
              suffix="%"
              icon={ClipboardCheck}
              to={`/reports/daily-compliance?${custom(week.from, week.to)}`}
              hint={prev ? <Change now={week.rate} before={prev.rate} /> : 'Working days that have an update'}
            />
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
    </>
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

/**
 * Attendance & HR for the chosen entity: attention (critical alerts, your approvals, absent, missing punches, late,
 * days to review), then live presence, punctuality, pending approvals and overtime waiting for you (or missing
 * punches for people who do not approve), then the detailed attention list and today's counts beside what is
 * coming up. One useActiveEntity, so the switcher and the numbers always agree.
 * @param {{ actions?: import('react').ReactNode }} props
 */
export function HrDashboard({ actions }) {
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

  const worked = d ? d.today.present + d.today.halfDay : 0;
  const punctuality = worked > 0 ? Math.max(0, Math.round(((worked - d.today.late) / worked) * 100)) : null;
  const waiting = d ? d.waiting.requests + d.waiting.leave : 0;
  const overtime = approvals.filter((a) => a.type?.kind === 'OVERTIME').length;

  return (
    <>
      <Greeting
        actions={
          <>
            {actions}
            <EntitySwitcher context={context} entityId={entityId} onChange={setEntityId} />
          </>
        }
      />
      <div className="flex flex-col gap-6">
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
            <TodayCounts hr={hr} />
          </div>
          <div className="flex min-w-0 flex-col gap-3">
            <ComingUp hr={hr} />
          </div>
        </div>
      </div>
    </>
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
