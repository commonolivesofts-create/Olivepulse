import { useState } from 'react';
import {
  AlarmClock,
  CalendarHeart,
  CalendarX,
  CheckCheck,
  CircleCheckBig,
  Clock,
  FolderKanban,
  Inbox,
  NotebookPen,
  Plane,
  UserCheck,
  Users,
} from 'lucide-react';
import { Alert } from '../../../components/ui/Alert.jsx';
import { KpiCard, KpiGrid } from '../../../components/ui/KpiCard.jsx';
import { WelcomeBanner } from '../../../components/ui/WelcomeBanner.jsx';
import { useDocumentTitle } from '../../../hooks/useDocumentTitle.js';
import { useAuth } from '../../auth/authContext.js';
import { EntitySwitcher } from '../../hrms/EntitySwitcher.jsx';
import { useActiveEntity } from '../../hrms/useActiveEntity.js';
import { EmployeeMonthReport } from '../EmployeeMonthReport.jsx';
import { useDashboard } from '../useDashboard.js';
import {
  AttendanceRateChart,
  AttendanceSummary,
  DepartmentRates,
  LeaveRequests,
  PresenceDonut,
} from './AttendanceWidgets.jsx';
import { localIso, pct, useHrDashboard, useMonthOverview, useTaskList, useTeamLeave } from './overviewData.js';
import { CompletionTrend, OverdueTasks, ProjectProgress, TeamUpdates } from './TaskInsights.jsx';
import { RecentTasks, TaskStatusDonut, UpcomingDeadlines } from './TaskWidgets.jsx';
import { TeamSchedule } from './TeamSchedule.jsx';

/*
 * The two Stage 19 dashboards. They are separate (product owner, 1 Dec 2026): Task Operations shows work,
 * Attendance & HR shows people. Someone with both follows the header switch; everyone else sees the one they have.
 * Modern revision: a banner with a live date, link chips and a headline ring, then KPI cards with a trend line and a
 * change chip, then the detail cards. Real data only, from existing APIs (overviewData.js, stage-19-plan.md).
 */

const monthLong = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' });
const firstNameOf = (me) => me.employee.displayName.split(' ')[0];
/** The change between the last two values of a series, or null when there are fewer than two. */
const lastChange = (series) => (series.length >= 2 ? Math.round((series.at(-1) - series.at(-2)) * 10) / 10 : null);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * Task Operations dashboard:
 *   1. banner: chips (active tasks, projects, due this week) and the completion ring
 *   2. KPI cards: completed this week, daily updates on time, due in 7 days, overdue
 *   3. task status · tasks completed per week · project progress and daily updates by team
 *   4. overdue · upcoming deadlines · deadline calendar
 *   5. recent tasks table (full width)
 */
export function TasksOverview() {
  useDocumentTitle('Task Operations');
  const { me, hasPermission } = useAuth();
  const teamTasks = hasPermission('reports.view') && me.role.dataScope !== 'SELF';
  const canTasks = hasPermission('tasks.view');
  const today = localIso(new Date());
  const report = useDashboard(teamTasks);
  const dueSoon = useTaskList({ view: 'all', status: 'open', due: 'next7', limit: 1 }, canTasks);
  const r = report.data;
  const tasks = r?.tasks ?? null;
  const loading = report.loading;

  const counted = tasks
    ? Object.entries(tasks.byStatus)
        .filter(([status]) => status !== 'CANCELLED' && status !== 'REJECTED' && status !== 'PENDING_APPROVAL')
        .reduce((sum, [, n]) => sum + n, 0)
    : 0;
  const completedShare = tasks ? pct(tasks.byStatus.COMPLETED ?? 0, counted) : null;
  const completedSeries = (r?.trends ?? []).map((w) => w.completed);
  const rateSeries = (r?.trends ?? []).map((w) => w.rate ?? 0);
  const completedChange = lastChange(completedSeries);
  const rateChange = lastChange(rateSeries);
  const due = dueSoon.meta?.total ?? null;

  const chips = [];
  if (tasks) chips.push({ key: 'open', label: plural(tasks.open, 'active task'), to: '/tasks', icon: CircleCheckBig });
  if (r?.projects) {
    chips.push({ key: 'projects', label: plural(r.projects.total, 'project'), to: '/projects', icon: FolderKanban });
  }
  if (due !== null) chips.push({ key: 'due', label: `${due} due this week`, to: '/tasks?due=next7', icon: Clock });

  return (
    <div className="flex flex-col gap-5">
      <WelcomeBanner
        name={firstNameOf(me)}
        description="Your team's work today: what is open, what is due and how projects are moving."
        chips={chips}
        ring={tasks ? { value: completedShare, label: 'of tasks completed' } : undefined}
      />
      {report.error && <Alert tone="error">{report.error.message}</Alert>}

      <KpiGrid className="gap-4">
        {teamTasks && (
          <KpiCard
            label="Completed this week"
            value={r ? r.thisWeek.completed : null}
            icon={CheckCheck}
            tone="success"
            to="/reports/employees"
            series={completedSeries}
            delta={completedChange === null ? undefined : { value: completedChange, unit: '' }}
          />
        )}
        {teamTasks && (
          <KpiCard
            label="Daily updates on time"
            value={r ? (r.thisWeek.rate ?? 0) : null}
            suffix="%"
            icon={NotebookPen}
            tone="brand"
            to="/reports/daily-compliance"
            series={rateSeries}
            delta={rateChange === null ? undefined : { value: rateChange, unit: ' pts' }}
          />
        )}
        {canTasks && (
          <KpiCard
            label="Due in 7 days"
            value={due}
            icon={Clock}
            tone="warning"
            to="/tasks?due=next7"
            hint="Open tasks with a deadline this week"
          />
        )}
        {teamTasks && (
          <KpiCard
            label="Overdue"
            value={tasks ? tasks.overdue : null}
            icon={AlarmClock}
            tone="danger"
            to="/tasks?due=overdue"
            hint={
              tasks?.resolution?.avgHours !== null && tasks?.resolution?.avgHours !== undefined
                ? `Tasks take ${tasks.resolution.avgHours} h on average to finish (30 days)`
                : 'Open tasks past their due date'
            }
          />
        )}
      </KpiGrid>

      {teamTasks && (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-[1fr_1.3fr_1fr]">
          <TaskStatusDonut tasks={tasks} loading={loading} />
          <CompletionTrend report={r} loading={loading} />
          <div className="flex flex-col gap-5 md:col-span-2 xl:col-span-1">
            <ProjectProgress report={r} loading={loading} />
            <TeamUpdates report={r} loading={loading} />
          </div>
        </div>
      )}

      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-[1fr_1fr_1.45fr]">
        {teamTasks && <OverdueTasks tasks={tasks} loading={loading} />}
        {canTasks && <UpcomingDeadlines enabled={canTasks} />}
        {canTasks && (
          <div className={teamTasks ? 'md:col-span-2 xl:col-span-1' : ''}>
            <TeamSchedule
              entityId={null}
              canHr={false}
              canTasks
              today={today}
              holidays={[]}
              title="Deadline calendar"
            />
          </div>
        )}
      </div>

      {canTasks && <RecentTasks enabled={canTasks} />}
    </div>
  );
}

/**
 * Attendance & HR dashboard:
 *   1. banner: chips (people, waiting for approval, holidays) and the present-today ring
 *   2. KPI cards with the last 14 days: present, absent, on leave, late (change against yesterday)
 *   3. attendance summary · employee presence · attendance rate
 *   4. leave requests · by department · attendance calendar
 *   5. every employee's attendance for the month (as on the Stage 18 HR dashboard)
 */
export function AttendanceOverview() {
  useDocumentTitle('Attendance & HR');
  const { me, hasPermission } = useAuth();
  const canLeave = hasPermission('leave_requests.view_team') || hasPermission('leave_requests.approve_all');
  const today = localIso(new Date());
  const entity = useActiveEntity(true);
  const entityId = entity.entityId || null;
  const hr = useHrDashboard(entityId);
  const [month, setMonth] = useState({ year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) });
  const overview = useMonthOverview(entityId, month.year, month.month);
  const leave = useTeamLeave(entityId, canLeave, today);
  const h = hr.data;
  const hrLoading = hr.loading || entity.loading;
  const monthName = monthLong.format(new Date(month.year, month.month - 1, 1));

  const trend = h?.trend ?? [];
  const series = {
    present: trend.map((t) => t.present + t.halfDay),
    absent: trend.map((t) => t.absent),
    leave: trend.map((t) => t.onLeave),
    late: trend.map((t) => t.late),
  };
  const change = (key, goodWhen) => {
    const value = lastChange(series[key]);
    return value === null ? undefined : { value, unit: '', goodWhen, label: 'vs yesterday' };
  };
  const present = h ? h.today.present + h.today.halfDay : null;
  const dayLink = `/hrms/attendance/day?entityId=${entityId}&date=${h?.date ?? today}`;

  const chips = [];
  if (h) {
    chips.push(
      {
        key: 'people',
        label: h.people.active === 1 ? '1 person' : `${h.people.active} people`,
        to: '/employees',
        icon: Users,
      },
      {
        key: 'waiting',
        label: `${h.waiting.requests + h.waiting.leave} waiting for approval`,
        to: '/hrms/approvals',
        icon: Inbox,
      },
      { key: 'holidays', label: plural(h.holidays.length, 'holiday') + ' in 30 days', icon: CalendarHeart },
    );
  }

  const periodOptions = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1 - i, 1);
    return { value: `${d.getFullYear()}-${d.getMonth() + 1}`, label: monthLong.format(d) };
  });
  const years = [Number(today.slice(0, 4)) - 1, Number(today.slice(0, 4))];

  return (
    <div className="flex flex-col gap-5">
      <WelcomeBanner
        name={firstNameOf(me)}
        description={`Your people today${h ? ` at ${h.entity.name}` : ''}: who is in, who is away and what waits for you.`}
        chips={chips}
        ring={h ? { value: pct(present, h.people.active), label: 'present today' } : undefined}
        actions={
          entity.context?.entities?.length > 1 && (
            <EntitySwitcher context={entity.context} entityId={entity.entityId} onChange={entity.setEntityId} />
          )
        }
      />
      {(hr.error || entity.error) && <Alert tone="error">{(hr.error ?? entity.error).message}</Alert>}

      <KpiGrid className="gap-4">
        <KpiCard
          label="Present today"
          value={present}
          icon={UserCheck}
          tone="success"
          to={dayLink}
          series={series.present}
          delta={change('present', 'up')}
        />
        <KpiCard
          label="Absent today"
          value={h ? h.today.absent : null}
          icon={CalendarX}
          tone="danger"
          to={dayLink}
          series={series.absent}
          delta={change('absent', 'down')}
        />
        <KpiCard
          label="On leave today"
          value={h ? h.today.onLeave : null}
          icon={Plane}
          tone="neutral"
          to="/hrms/leave/calendar"
          series={series.leave}
          delta={change('leave', 'down')}
        />
        <KpiCard
          label="Late today"
          value={h ? h.today.late : null}
          icon={AlarmClock}
          tone="warning"
          to={dayLink}
          series={series.late}
          delta={change('late', 'down')}
        />
      </KpiGrid>

      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-[1fr_1fr_1.4fr]">
        <AttendanceSummary hr={h} loading={hrLoading} dayLink={dayLink} />
        <PresenceDonut hr={h} loading={hrLoading} />
        <div className="md:col-span-2 xl:col-span-1">
          <AttendanceRateChart
            month={month}
            setMonth={setMonth}
            overview={overview.data}
            loading={overview.loading}
            today={today}
            years={years}
          />
        </div>
      </div>

      <div
        className={`grid gap-5 md:grid-cols-2 ${canLeave ? 'xl:grid-cols-[1fr_1fr_1.45fr]' : 'xl:grid-cols-[1fr_1.45fr]'}`}
      >
        {canLeave && (
          <LeaveRequests
            rows={leave.data}
            loading={leave.loading || entity.loading}
            today={today}
            link="/hrms/leave/approvals"
          />
        )}
        <DepartmentRates overview={overview.data} loading={overview.loading} monthName={monthName} />
        <div className={canLeave ? 'md:col-span-2 xl:col-span-1' : ''}>
          <TeamSchedule
            entityId={entityId}
            canHr
            canTasks={false}
            today={today}
            holidays={h?.holidays}
            title="Attendance calendar"
          />
        </div>
      </div>

      {overview.data?.noShiftDays > 0 && (
        <Alert tone="warning">
          {overview.data.noShiftDays} day(s) this month have no shift, so weekly offs count as working days. Set up
          shifts to make the month exact.
        </Alert>
      )}
      {overview.data && (
        <EmployeeMonthReport
          data={overview.data}
          period={`${month.year}-${month.month}`}
          periodOptions={periodOptions}
          onPeriod={(value) => {
            const [y, m] = value.split('-').map(Number);
            setMonth({ year: y, month: m });
          }}
        />
      )}
    </div>
  );
}
