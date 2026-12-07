import { useState } from 'react';
import { AlarmClock, CalendarX, CheckCheck, Inbox, NotebookPen, Plane } from '../../../components/ui/symbols.jsx';
import { Alert } from '../../../components/ui/Alert.jsx';
import { KpiCard, KpiGrid } from '../../../components/ui/KpiCard.jsx';
import { HeroKpiRow, HeroStat } from '../../../components/ui/HeroStat.jsx';
import { LinkButton } from '../../../components/ui/LinkButton.jsx';
import { PageHeader } from '../../../components/ui/PageHeader.jsx';
import { greetingFor } from '../../../components/ui/greeting.js';
import { useDocumentTitle } from '../../../hooks/useDocumentTitle.js';
import { useAuth } from '../../auth/authContext.js';
import { EntitySwitcher } from '../../hrms/EntitySwitcher.jsx';
import { useActiveEntity } from '../../hrms/useActiveEntity.js';
import { EmployeeMonthReport } from '../EmployeeMonthReport.jsx';
import { WaitingForApproval } from '../HomeSections.jsx';
import { useDashboard } from '../useDashboard.js';
import {
  AttendanceRateChart,
  AttendanceSummary,
  DepartmentRates,
  LeaveRequests,
  PresenceDonut,
} from './AttendanceWidgets.jsx';
import {
  localIso,
  pct,
  presenceParts,
  taskGroups,
  useHrDashboard,
  useMonthOverview,
  useTaskList,
  useTeamLeave,
} from './overviewData.js';
import { CompletionTrend, OverdueTasks, ProjectProgress, TeamUpdates } from './TaskInsights.jsx';
import { RecentTasks, TaskStatusDonut, UpcomingDeadlines } from './TaskWidgets.jsx';
import { TeamSchedule } from './TeamSchedule.jsx';

/*
 * Stage 20 (mockup v2): each dashboard opens with the page title (date eyebrow, greeting, scope pill, main action),
 * then the accent hero tile and three KPI cards, then the detail cards in a 2 : 1 grid. Not built from the mockup,
 * because there is no data for them: the live punch ticker and the 15-minute check-in flow (no feed or per-punch
 * endpoint), sprints and geofence.
 *
 * The two Stage 19 dashboards. They are separate (product owner, 1 Dec 2026): Task Operations shows work,
 * Attendance & HR shows people. Someone with both follows the header switch; everyone else sees the one they have.
 * Modern revision: a banner with a live date, link chips and a headline ring, then KPI cards with a trend line and a
 * change chip, then the detail cards. Real data only, from existing APIs (overviewData.js, stage-19-plan.md).
 */

const monthLong = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' });
const dayLong = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
/** "Good morning, Ada" */
const greet = (me) => `${greetingFor(new Date().getHours())}, ${me.employee.displayName.split(' ')[0]}`;
/** The detail grid of the mockup: 2 : 1 from 1180px, one column below. */
const STACK = 'grid grid-cols-1 gap-4 min-[1180px]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]';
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

  // Hero parts: the open task groups (completed is not open).
  const openParts = tasks
    ? taskGroups(tasks.byStatus)
        .filter((g) => g.key !== 'completed')
        .map((g) => ({ key: g.key, label: g.label, value: g.value }))
    : [];
  const heroChip = [
    r?.projects ? plural(r.projects.total, 'project') : null,
    due !== null ? `${due} due this week` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        eyebrow={`Task Operations · ${dayLong.format(new Date())}`}
        title={greet(me)}
        scope={
          teamTasks ? (completedShare === null ? 'Your team' : `${completedShare}% of tasks completed`) : 'Your tasks'
        }
        actions={
          hasPermission('tasks.create') && (
            <LinkButton to="/tasks/new" variant="ink" icon="add">
              New task
            </LinkButton>
          )
        }
      />
      {report.error && <Alert tone="error">{report.error.message}</Alert>}

      {teamTasks ? (
        <HeroKpiRow>
          <HeroStat
            label="Open tasks"
            chip={heroChip || undefined}
            value={tasks ? tasks.open : null}
            to="/tasks"
            parts={openParts}
          />
          <KpiCard
            label="Completed this week"
            value={r ? r.thisWeek.completed : null}
            icon={CheckCheck}
            tone="success"
            to="/reports/employees"
            series={completedSeries}
            delta={completedChange === null ? undefined : { value: completedChange, unit: '' }}
          />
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
        </HeroKpiRow>
      ) : (
        canTasks && (
          <KpiGrid>
            <KpiCard
              label="Due in 7 days"
              value={due}
              icon="schedule"
              tone="warning"
              to="/tasks?due=next7"
              hint="Open tasks with a deadline this week"
            />
          </KpiGrid>
        )
      )}

      {/* D-127: approvers find tasks waiting for them on Home (only when there are some). */}
      {canTasks && <WaitingForApproval />}

      {teamTasks && (
        <div className={STACK}>
          <CompletionTrend report={r} loading={loading} />
          <TaskStatusDonut tasks={tasks} loading={loading} />
        </div>
      )}
      {teamTasks && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 min-[1180px]:grid-cols-3">
          <ProjectProgress report={r} loading={loading} />
          <TeamUpdates report={r} loading={loading} />
          <OverdueTasks tasks={tasks} loading={loading} />
        </div>
      )}

      {canTasks && (
        <div className={STACK}>
          <TeamSchedule entityId={null} canHr={false} canTasks today={today} holidays={[]} title="Deadline calendar" />
          <UpcomingDeadlines enabled={canTasks} />
        </div>
      )}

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

  const parts = h ? presenceParts(h) : null;
  const waiting = h ? h.waiting.requests + h.waiting.leave : null;

  const periodOptions = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1 - i, 1);
    return { value: `${d.getFullYear()}-${d.getMonth() + 1}`, label: monthLong.format(d) };
  });
  const years = [Number(today.slice(0, 4)) - 1, Number(today.slice(0, 4))];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        eyebrow={`Attendance & HR · ${dayLong.format(new Date())}`}
        title={greet(me)}
        scope={h ? `${h.entity.name} · ${h.people.active === 1 ? '1 person' : `${h.people.active} people`}` : undefined}
        actions={
          <>
            {entity.context?.entities?.length > 1 && (
              <EntitySwitcher context={entity.context} entityId={entity.entityId} onChange={entity.setEntityId} />
            )}
            <LinkButton to={dayLink} variant="ink" icon="fingerprint">
              Today's attendance
            </LinkButton>
          </>
        }
      />
      {(hr.error || entity.error) && <Alert tone="error">{(hr.error ?? entity.error).message}</Alert>}

      <HeroKpiRow>
        <HeroStat
          label="Present today"
          chip={h ? `${pct(present, h.people.active)}%` : undefined}
          value={present}
          total={h ? h.people.active : null}
          to={dayLink}
          parts={
            parts
              ? [
                  { key: 'onTime', label: 'On time', value: parts.onTime },
                  { key: 'late', label: 'Late', value: parts.late },
                  { key: 'leave', label: 'On leave', value: parts.leave },
                  { key: 'absent', label: 'Absent', value: parts.absent },
                ]
              : []
          }
        />
        <KpiCard
          label="Needs your decision"
          value={waiting}
          icon={Inbox}
          tone="warning"
          to="/hrms/approvals"
          hint={
            h ? `${plural(h.waiting.requests, 'request')} · ${plural(h.waiting.leave, 'leave request')}` : undefined
          }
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
          hint={h ? `${plural(h.holidays.length, 'holiday')} in the next 30 days` : undefined}
        />
      </HeroKpiRow>

      <div className={STACK}>
        <AttendanceRateChart
          month={month}
          setMonth={setMonth}
          overview={overview.data}
          loading={overview.loading}
          today={today}
          years={years}
        />
        <PresenceDonut hr={h} loading={hrLoading} />
      </div>

      <div className={STACK}>
        <TeamSchedule
          entityId={entityId}
          canHr
          canTasks={false}
          today={today}
          holidays={h?.holidays}
          title="Attendance calendar"
        />
        {canLeave ? (
          <LeaveRequests
            rows={leave.data}
            loading={leave.loading || entity.loading}
            today={today}
            link="/hrms/leave/approvals"
          />
        ) : (
          <AttendanceSummary hr={h} loading={hrLoading} dayLink={dayLink} />
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 min-[1180px]:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        {canLeave && <AttendanceSummary hr={h} loading={hrLoading} dayLink={dayLink} />}
        <div className={canLeave ? '' : 'min-[1180px]:col-span-2'}>
          <DepartmentRates overview={overview.data} loading={overview.loading} monthName={monthName} />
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
