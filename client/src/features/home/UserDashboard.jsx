import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  CalendarClock,
  CircleCheck,
  Clock,
  Flame,
  Fingerprint,
  ListChecks,
  Palmtree,
  Play,
  Star,
  Target,
  Timer,
} from 'lucide-react';
import { DashboardHero } from '../../components/ui/DashboardHero.jsx';
import { KpiCard, KpiGrid } from '../../components/ui/KpiCard.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useAuth } from '../auth/authContext.js';
import { AttendanceStatusBadge } from '../hrms/AttendanceBadges.jsx';
import { fetchAttendanceMonth } from '../hrms/hrmsApi.js';
import { formatMinutes, localToday, thisMonth, timeIn } from '../hrms/hrmsLabels.js';
import { useActiveEntity } from '../hrms/useActiveEntity.js';
import { fetchLeaveBalances } from '../leave/leaveApi.js';
import { days as dayCount } from '../leave/leaveLabels.js';
import { PriorityBadge } from '../projects/ProjectBadges.jsx';
import { TaskStatusBadge } from '../tasks/TaskBadges.jsx';
import { listTasks, transitionTask } from '../tasks/tasksApi.js';
import { formatDue } from '../tasks/taskLabels.js';
import { Pane } from './Board.jsx';
import { DeductionCard } from './DeductionCard.jsx';
import { onTimeStreak, quickMove } from './userPanel.js';

/*
 * The unified user panel (Stage 18G, brief "Unified User Panel"): tasks and attendance on one page, no switch, the
 * most urgent first. Top to bottom:
 *   1. the hero: greeting, live clock, headline about your tasks, ring = today's worked share of the shift,
 *   2. the priority strip: Attendance pulse (status, in/out from the devices, a live timer while at work) and
 *      Urgent focus (your most urgent task with one-click Start / Complete),
 *   3. KPIs: hours today, priority tasks completed this week, on-time streak, tasks due in 48h,
 *   4. split view: your open tasks grouped Overdue / Today / Upcoming / No due date, with inline Start / Complete
 *      (left, 65%); recent attendance and leave balances (right, 35%).
 * Real data only (D-11), from requests the app already makes. There is no web clock-in (attendance comes from the
 * biometric devices), so the attendance card links to My attendance instead. Each part shows only with permission.
 */

const PRIORITY_RANK = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
const byUrgency = (a, b) =>
  (PRIORITY_RANK[a.priority] ?? 9) - (PRIORITY_RANK[b.priority] ?? 9) ||
  String(a.dueAt ?? '9').localeCompare(String(b.dueAt ?? '9'));
const localDateOf = (iso) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const mondayOfThisWeek = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
};
const toMinutes = (hhmm) => {
  const [h, m] = String(hhmm).split(':').map(Number);
  return h * 60 + m;
};

const dateLabel = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
const shortDay = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

function greeting(hour) {
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

/** Ticks every second while mounted (live timers). */
function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

/** HH:MM:SS since `fromIso` (a running shift timer). */
function Elapsed({ fromIso }) {
  const now = useNow();
  const total = Math.max(0, Math.floor((now - new Date(fromIso).getTime()) / 1000));
  const pad = (n) => String(n).padStart(2, '0');
  return (
    <span className="font-mono tabular-nums">
      {pad(Math.floor(total / 3600))}:{pad(Math.floor((total % 3600) / 60))}:{pad(total % 60)}
    </span>
  );
}

// ------------------------------------------------------------------ data

/** My open tasks and the ones I completed recently (to count priority tasks done this week). */
function useMyTasks(enabled) {
  const loadOpen = useCallback(
    (signal) =>
      enabled
        ? listTasks({ view: 'mine', status: 'open', sort: 'dueAt', order: 'asc', limit: 100 }, signal)
        : Promise.resolve({ data: null }),
    [enabled],
  );
  const loadDone = useCallback(
    (signal) =>
      enabled
        ? listTasks({ view: 'mine', status: 'COMPLETED', sort: 'updatedAt', order: 'desc', limit: 100 }, signal)
        : Promise.resolve({ data: null }),
    [enabled],
  );
  const open = useApiData(loadOpen);
  const done = useApiData(loadDone);
  const reload = () => {
    open.reload();
    done.reload();
  };
  return { open, done, reload };
}

/** This month of my attendance in the active entity (null without HRMS access or an entity). */
function useMyMonth(entityId) {
  const load = useCallback(
    (signal) =>
      entityId ? fetchAttendanceMonth({ entityId, month: thisMonth() }, signal) : Promise.resolve({ data: null }),
    [entityId],
  );
  return useApiData(load);
}

/** Today's attendance, worked minutes (live while at work) and the share of the shift. */
function todayFrom(month) {
  if (!month) return null;
  const row = month.rows.find((r) => r.date === month.today) ?? null;
  const day = row?.day ?? null;
  const atWork = Boolean(day?.effectiveInAt && !day?.effectiveOutAt);
  const expected = row?.timing ? toMinutes(row.timing.end) - toMinutes(row.timing.start) : null;
  return { row, day, atWork, expected: expected > 0 ? expected : null, tz: month.entity.timezone };
}

// ------------------------------------------------------------------ page

export function UserDashboard() {
  const { hasPermission } = useAuth();
  const hrms = hasPermission('hrms.view') && hasPermission('attendance.view_own');
  return hrms ? <WithEntity /> : <Panel entityId={null} />;
}

/** People with HRMS self-service: find their entity first (the same choice as the HRMS pages). */
function WithEntity() {
  const { entityId } = useActiveEntity();
  return <Panel entityId={entityId || null} />;
}

function Panel({ entityId }) {
  const { me, hasPermission } = useAuth();
  const canTasks = hasPermission('tasks.view');
  const canMove = hasPermission('tasks.transition');
  const canLeave = Boolean(entityId) && hasPermission('leave_balances.view_own');
  const tasks = useMyTasks(canTasks);
  const month = useMyMonth(entityId);
  const today = todayFrom(month.data);
  const now = useNow();

  const open = tasks.open.data ?? [];
  const todayIso = localToday();
  const in48h = now + 48 * 3600 * 1000;
  const overdue = open.filter((t) => t.overdue).sort(byUrgency);
  const dueToday = open.filter((t) => !t.overdue && t.dueAt && localDateOf(t.dueAt) === todayIso).sort(byUrgency);
  const upcoming = open.filter((t) => !t.overdue && t.dueAt && localDateOf(t.dueAt) > todayIso);
  const noDue = open.filter((t) => !t.dueAt).sort(byUrgency);
  const dueSoon = open.filter((t) => t.dueAt && new Date(t.dueAt).getTime() <= in48h).length;
  const focus = overdue[0] ?? dueToday[0] ?? upcoming[0] ?? noDue[0] ?? null;
  const monday = mondayOfThisWeek().getTime();
  const priorityDone = (tasks.done.data ?? []).filter(
    (t) => t.completedAt && new Date(t.completedAt).getTime() >= monday && ['CRITICAL', 'HIGH'].includes(t.priority),
  ).length;

  let workedToday = today?.day?.workedMinutes ?? null;
  if (today?.atWork) workedToday = Math.floor((now - new Date(today.day.effectiveInAt).getTime()) / 60000);
  const shareOfShift =
    workedToday !== null && today?.expected ? Math.min(100, Math.round((workedToday / today.expected) * 100)) : null;
  const streak = onTimeStreak(month.data);

  const first = me.employee.displayName.split(' ')[0];
  const hour = new Date(now).getHours();
  let headline = null;
  if (canTasks && tasks.open.data) {
    headline =
      overdue.length + dueToday.length === 0
        ? `Nothing is overdue or due today — ${open.length} open ${open.length === 1 ? 'task' : 'tasks'} in all.`
        : `${dueToday.length} due today · ${overdue.length} overdue · ${open.length} open in all.`;
  }
  const moved = () => tasks.reload();

  return (
    <div className="flex flex-col gap-6">
      <DashboardHero
        eyebrow={dateLabel.format(new Date(now))}
        title={`${greeting(hour)}, ${first}`}
        subtitle={[me.role.name, me.employee.jobTitle, me.employee.employeeCode].filter(Boolean).join(' · ')}
        headline={headline}
        ring={shareOfShift !== null ? { value: shareOfShift, label: "of today's shift" } : undefined}
      />

      {/* Priority strip: attendance on the left, the one task that matters most on the right. */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {entityId && <AttendancePulse month={month} today={today} />}
        {canTasks && (
          <UrgentFocus
            loading={tasks.open.loading && !tasks.open.data}
            task={focus}
            canMove={canMove}
            myId={me.employee.id}
            onMoved={moved}
          />
        )}
      </div>

      <KpiGrid>
        {entityId && (
          <KpiCard
            label="Logged today"
            value={workedToday === null ? null : Math.round((workedToday / 60) * 10) / 10}
            suffix=" h"
            icon={Clock}
            to="/hrms/my-attendance"
            hint={today?.atWork ? 'Counting live from your first punch' : 'From your punches today'}
          />
        )}
        {canTasks && (
          <KpiCard
            label="Priority tasks done"
            value={tasks.done.data ? priorityDone : null}
            icon={Star}
            to="/tasks?status=COMPLETED"
            hint="High and critical, this week"
          />
        )}
        {entityId && (
          <KpiCard
            label="On-time streak"
            value={streak}
            suffix={streak === 1 ? ' day' : ' days'}
            tone="success"
            icon={Flame}
            to="/hrms/my-attendance"
            hint="Working days in a row this month without coming in late"
          />
        )}
        {canTasks && (
          <KpiCard
            label="Due in 48 hours"
            value={tasks.open.data ? dueSoon : null}
            tone="warning"
            icon={CalendarClock}
            to="/tasks"
            hint={overdue.length ? `${overdue.length} already overdue` : 'Including today'}
          />
        )}
      </KpiGrid>

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,13fr)_minmax(0,7fr)]">
        {canTasks && (
          <Pane
            title="My tasks"
            description={`${open.length} open · most urgent first`}
            icon={ListChecks}
            actions={<MoreLink to="/tasks">All tasks</MoreLink>}
            bodyClassName="px-2 pb-3"
          >
            {tasks.open.loading && !tasks.open.data ? (
              <Spinner className="p-2" />
            ) : (
              <div className="flex flex-col gap-3">
                <TaskGroup
                  title="Overdue"
                  tone="danger"
                  tasks={overdue}
                  canMove={canMove}
                  myId={me.employee.id}
                  onMoved={moved}
                />
                <TaskGroup
                  title="Today"
                  tone="warning"
                  tasks={dueToday}
                  canMove={canMove}
                  myId={me.employee.id}
                  onMoved={moved}
                />
                <TaskGroup
                  title="Upcoming"
                  tone="info"
                  tasks={upcoming}
                  canMove={canMove}
                  myId={me.employee.id}
                  onMoved={moved}
                />
                <TaskGroup
                  title="No due date"
                  tone="neutral"
                  tasks={noDue}
                  canMove={canMove}
                  myId={me.employee.id}
                  onMoved={moved}
                />
                {open.length === 0 && (
                  <p className="flex items-center gap-2 px-2 py-2 text-small text-success-text">
                    <CircleCheck aria-hidden="true" /> You have no open tasks.
                  </p>
                )}
              </div>
            )}
          </Pane>
        )}
        <div className="flex min-w-0 flex-col gap-3">
          {entityId && <RecentAttendance month={month} entityId={entityId} />}
          {canLeave && <LeaveBalances entityId={entityId} employeeId={me.employee.id} />}
          {entityId && hasPermission('payslips.view_own') && <DeductionCard />}
        </div>
      </div>
    </div>
  );
}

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

// ------------------------------------------------------------------ priority strip

/** Status of today, first in / last out from the devices, and a live timer while at work. */
function AttendancePulse({ month, today }) {
  if (month.loading && !month.data) return <Skeleton className="h-[176px] rounded-2xl" />;
  if (!month.data) return null;
  const { row, day, atWork, tz } = today;
  let state = { label: 'Not in yet', tone: 'neutral' };
  if (atWork) state = { label: 'At work', tone: 'success' };
  else if (day?.effectiveOutAt) state = { label: 'Done for today', tone: 'info' };
  if (day?.statusCode === 'LEAVE') state = { label: 'On leave', tone: 'info' };
  return (
    <section
      aria-label="Attendance today"
      className="glass lift scroll-reveal relative overflow-hidden rounded-2xl p-5"
    >
      <div className="kpi-mesh pointer-events-none absolute inset-0" aria-hidden="true" />
      <div className="relative flex items-start justify-between gap-3">
        <div>
          <p className="text-caption font-medium text-ink-muted">Attendance today</p>
          <p className="mt-1 flex items-center gap-2 text-heading font-semibold text-ink">
            {atWork && <span className="live-dot" aria-hidden="true" />}
            {state.label}
          </p>
        </div>
        <span className="flex size-[36px] items-center justify-center rounded-xl border border-primary/15 bg-primary-soft text-primary">
          <Fingerprint className="size-4" aria-hidden="true" />
        </span>
      </div>
      <div className="relative mt-4 flex flex-wrap items-end gap-x-8 gap-y-3">
        {atWork && (
          <div>
            <p className="text-overline font-medium tracking-wider text-ink-muted uppercase">Time at work</p>
            <p className="text-[28px] leading-none font-semibold text-ink">
              <Elapsed fromIso={day.effectiveInAt} />
            </p>
          </div>
        )}
        <dl className="flex gap-6 text-small">
          <div>
            <dt className="text-overline font-medium tracking-wider text-ink-muted uppercase">In</dt>
            <dd className="font-mono font-semibold text-ink">{timeIn(day?.effectiveInAt, tz, row?.date)}</dd>
          </div>
          <div>
            <dt className="text-overline font-medium tracking-wider text-ink-muted uppercase">Out</dt>
            <dd className="font-mono font-semibold text-ink">{timeIn(day?.effectiveOutAt, tz, row?.date)}</dd>
          </div>
          <div>
            <dt className="text-overline font-medium tracking-wider text-ink-muted uppercase">Shift</dt>
            <dd className="font-mono font-semibold text-ink">
              {row?.timing ? `${row.timing.start}–${row.timing.end}` : '—'}
            </dd>
          </div>
        </dl>
      </div>
      <div className="relative mt-4 flex items-center justify-between gap-3">
        <p className="text-caption text-ink-muted">From the biometric devices; may lag a few minutes.</p>
        <MoreLink to="/hrms/my-attendance">My attendance</MoreLink>
      </div>
    </section>
  );
}

/** One-click Start / Complete; shows the server's message if the move is not allowed. */
function QuickAction({ task, canMove, myId, onMoved, size = 'sm' }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const move = quickMove(task);
  if (!move || !canMove || Number(task.assignee?.id) !== Number(myId)) return null;
  const Icon = move.icon;
  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      await transitionTask(task.id, move.to, task.rowVersion);
      onMoved();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };
  return (
    <span className="flex flex-col items-end gap-1">
      <motion.button
        type="button"
        whileTap={{ scale: 0.96 }}
        onClick={run}
        disabled={busy}
        aria-busy={busy || undefined}
        aria-label={`${move.label}: ${task.title}`}
        className={`inline-flex items-center gap-1.5 rounded-lg font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-60 ${
          size === 'lg'
            ? 'h-control bg-fill px-3.5 text-small text-on-fill hover:bg-fill-hover max-sm:h-touch'
            : 'h-[28px] border border-primary/20 bg-primary-soft px-2.5 text-caption text-primary hover:bg-primary/15 max-sm:h-touch'
        }`}
      >
        <Icon className="size-3.5" aria-hidden="true" />
        {move.label}
      </motion.button>
      {error && (
        <span role="alert" className="max-w-56 text-right text-caption text-danger-text">
          {error}
        </span>
      )}
    </span>
  );
}

/** The task that matters most now: overdue first, then due today, by priority. */
function UrgentFocus({ loading, task, canMove, myId, onMoved }) {
  if (loading) return <Skeleton className="h-[176px] rounded-2xl" />;
  return (
    <section aria-label="Urgent focus" className="glass lift scroll-reveal relative overflow-hidden rounded-2xl p-5">
      <div className="kpi-mesh pointer-events-none absolute inset-0" aria-hidden="true" />
      <div className="relative flex items-start justify-between gap-3">
        <p className="text-caption font-medium text-ink-muted">Urgent focus</p>
        <span className="flex size-[36px] items-center justify-center rounded-xl border border-primary/15 bg-primary-soft text-primary">
          <Target className="size-4" aria-hidden="true" />
        </span>
      </div>
      {!task ? (
        <p className="relative mt-3 flex items-center gap-2 text-body font-medium text-success-text">
          <CircleCheck aria-hidden="true" /> Nothing urgent — you are on top of your work.
        </p>
      ) : (
        <>
          <Link
            to={`/tasks/${task.id}`}
            className="relative mt-1 block text-heading font-semibold text-ink hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            {task.title}
          </Link>
          <p className="relative mt-2 flex flex-wrap items-center gap-2 text-caption text-ink-muted">
            <span className="font-mono">{task.taskNo}</span>
            <PriorityBadge value={task.priority} />
            <TaskStatusBadge status={task.status} />
            {task.project && <span>{task.project.name}</span>}
          </p>
          <div className="relative mt-4 flex flex-wrap items-center justify-between gap-3">
            <span className={`text-small font-medium ${task.overdue ? 'text-danger-text' : 'text-ink'}`}>
              {task.dueAt ? `Due ${formatDue(task.dueAt)}` : 'No due date'}
            </span>
            <span className="flex items-center gap-2">
              <QuickAction task={task} canMove={canMove} myId={myId} onMoved={onMoved} size="lg" />
              <MoreLink to={`/tasks/${task.id}`}>Open</MoreLink>
            </span>
          </div>
        </>
      )}
    </section>
  );
}

// ------------------------------------------------------------------ split view

const GROUP_DOT = { danger: 'bg-danger', warning: 'bg-warning', info: 'bg-info', neutral: 'bg-ink-muted' };

/** A heading with its count and the tasks of that group, each with its one-click move. Empty groups are hidden. */
function TaskGroup({ title, tone, tasks, canMove, myId, onMoved }) {
  if (tasks.length === 0) return null;
  return (
    <section aria-label={title}>
      <h3 className="mb-1 flex items-center gap-2 px-2 text-overline font-semibold tracking-wider text-ink-muted uppercase">
        <span aria-hidden="true" className={`size-1.5 rounded-full ${GROUP_DOT[tone]}`} />
        {title}
        <span className="font-mono">{tasks.length}</span>
      </h3>
      <ul className="flex flex-col">
        {tasks.map((task, i) => (
          <motion.li
            key={task.id}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: Math.min(i, 8) * 0.03 }}
            className="flex items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-surface-alt"
          >
            <span className="min-w-0 flex-1">
              <Link
                to={`/tasks/${task.id}`}
                className="block truncate text-small font-medium text-ink hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                {task.title}
              </Link>
              <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-caption text-ink-muted">
                <span className="font-mono">{task.taskNo}</span>
                <PriorityBadge value={task.priority} />
                <TaskStatusBadge status={task.status} />
                {task.dueAt && (
                  <span className={task.overdue ? 'text-danger-text' : ''}>due {formatDue(task.dueAt)}</span>
                )}
              </span>
            </span>
            <QuickAction task={task} canMove={canMove} myId={myId} onMoved={onMoved} />
          </motion.li>
        ))}
      </ul>
    </section>
  );
}

/** The last 7 recorded days: in / out, hours and the result. */
function RecentAttendance({ month }) {
  const data = month.data;
  const rows = data
    ? data.rows
        .filter((r) => r.date <= data.today && r.dayType !== 'NOT_ASSIGNED')
        .slice(-7)
        .reverse()
    : [];
  return (
    <Pane
      title="Recent attendance"
      description="This month, newest first"
      icon={Timer}
      actions={<MoreLink to="/hrms/my-attendance">All</MoreLink>}
      bodyClassName="px-2 pb-3"
    >
      {month.loading && !data && <Spinner className="p-2" rows={5} />}
      {data && rows.length === 0 && <p className="px-2 py-2 text-small text-ink-muted">No days yet this month.</p>}
      {rows.length > 0 && (
        <ul className="flex flex-col">
          {rows.map((r) => (
            <li key={r.date} className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-surface-alt">
              <span className="w-24 shrink-0 text-small font-medium text-ink">
                {shortDay.format(new Date(`${r.date}T12:00:00`))}
              </span>
              <span className="min-w-0 flex-1 font-mono text-caption text-ink-muted tabular-nums">
                {timeIn(r.day?.effectiveInAt, data.entity.timezone, r.date)} –{' '}
                {timeIn(r.day?.effectiveOutAt, data.entity.timezone, r.date)}
                {r.day ? ` · ${formatMinutes(r.day.workedMinutes)}` : ''}
              </span>
              <AttendanceStatusBadge day={r.day} dayType={r.dayType} />
            </li>
          ))}
        </ul>
      )}
    </Pane>
  );
}

/** My leave balances this year, a bar per type (used against what I have). */
function LeaveBalances({ entityId, employeeId }) {
  const year = new Date().getFullYear();
  const load = useCallback(
    (signal) => fetchLeaveBalances({ entityId, employeeId, year }, signal),
    [entityId, employeeId, year],
  );
  const { data, loading } = useApiData(load);
  const types = (data?.types ?? []).filter((t) => t.leaveType.status === 'ACTIVE').slice(0, 5);
  return (
    <Pane
      title="Leave balance"
      description={`${year}`}
      icon={Palmtree}
      actions={<MoreLink to="/hrms/my-leave">My leave</MoreLink>}
    >
      {loading && !data && <Spinner rows={3} />}
      {data && types.length === 0 && <p className="text-small text-ink-muted">No leave types set up for you yet.</p>}
      {types.length > 0 && (
        <ul className="flex flex-col gap-3">
          {types.map((t) => {
            const pct =
              t.entitlement > 0 ? Math.max(0, Math.min(100, Math.round((t.remaining / t.entitlement) * 100))) : 0;
            return (
              <li key={t.leaveType.id}>
                <div className="flex items-baseline justify-between gap-2 text-small">
                  <span className="font-medium text-ink">{t.leaveType.name}</span>
                  <span className="font-mono text-ink-muted">
                    <span className={`font-semibold ${t.remaining < 0 ? 'text-danger-text' : 'text-ink'}`}>
                      {dayCount(t.remaining)}
                    </span>{' '}
                    left
                    {t.usedDays ? ` · ${dayCount(t.usedDays)} used` : ''}
                    {t.pending ? ` · ${dayCount(t.pending)} pending` : ''}
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-alt" aria-hidden="true">
                  <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Pane>
  );
}
