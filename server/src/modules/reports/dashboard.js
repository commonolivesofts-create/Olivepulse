import { Op, QueryTypes } from 'sequelize';
import { sequelize, Employee } from '../../database/models/index.js';
import { CLOSED_STATUSES } from '../../database/models/tasks.js';
import { getTaskScope, getTaskPeopleIds, getSelfAndDescendantIds } from '../../services/scope.service.js';
import { addDays, weekdayIso } from '../../utils/workTime.js';
import { getCalendar, getPolicy } from '../dailyReports/policy.service.js';
import { todayIn } from '../dailyReports/workdays.js';
import { belongsInPeriod, countDays, loadPeopleDays, totalCounts } from './compliance.report.js';
import { reportPeople } from './people.js';
import { resolvePeriod } from './period.js';
import { completionEvents } from './taskMetrics.js';
import { isOpen, percent } from './taskData.js';
import { visibleProjectsCondition } from '../projects/projects.repository.js';
import { reportedTaskSql, visibleTasksCondition } from '../tasks/tasks.repository.js';

/**
 * Role dashboards (spec 6.1, D-86). Every number is worked out by the same rules as the report it links to —
 * the register (compliance.report.js), the work summary (completionEvents), task performance and project
 * progress — so a dashboard number and its report can never disagree (AC-12, MET-02; checked for every role
 * in tests/dashboard.test.js). The days and completions are loaded once for all 8 weeks and then split into
 * weeks and teams (5D-3 speed test), instead of running the register 18 times.
 */

const WEEKS = 8;

/** The last 8 weeks (Monday–Sunday); the last one is this week, up to today. */
export function lastWeeks(today, count = WEEKS) {
  const monday = addDays(today, 1 - weekdayIso(today));
  return Array.from({ length: count }, (_, i) => {
    const from = addDays(monday, -7 * (count - 1 - i));
    const to = i === count - 1 ? today : addDays(from, 6);
    return { from, to };
  });
}

/** Register totals for some people over some dates — exactly what the register shows for that period. */
function registerTotals(people, daysByPerson, from, to) {
  const rows = [];
  for (const person of people) {
    const days = daysByPerson.get(Number(person.id)).filter((d) => d.date >= from && d.date <= to);
    const counts = countDays(days);
    if (belongsInPeriod(person, counts)) rows.push(counts);
  }
  return totalCounts(rows);
}

/** Weekly compliance (register totals) and completed tasks (work summary totals) for the caller's scope. */
function trends(weeks, people, daysByPerson, events, calendar) {
  return weeks.map((week) => {
    const totals = registerTotals(people, daysByPerson, week.from, week.to);
    const { startAt, endAt } = resolvePeriod(calendar, { period: 'custom', ...week });
    // The work summary counts each task once per person who completed it in the period.
    const completed = new Set(
      events.filter((e) => e.at >= startAt && e.at < endAt).map((e) => `${e.employeeId}:${e.taskId}`),
    ).size;
    return { ...week, rate: totals.rate, expected: totals.expected, completed };
  });
}

/**
 * Compliance this month per team (D-86): each person reporting to the caller with their own tree — the same
 * as the register filtered by that manager. An Admin at the top without direct reports sees the top-level
 * people instead.
 */
async function teams(auth, people, daysByPerson, month) {
  const taskPeople = (await getTaskPeopleIds({ activeOnly: true })).filter((id) => id !== Number(auth.employee.id));
  const onlyTaskPeople = { [Op.in]: taskPeople.length ? taskPeople : [0] };
  let leads = await Employee.findAll({
    where: { managerEmployeeId: auth.employee.id, status: 'ACTIVE', id: onlyTaskPeople },
    order: [['displayName', 'ASC']],
  });
  if (leads.length === 0 && auth.role.dataScope === 'ALL') {
    leads = await Employee.findAll({
      where: { managerEmployeeId: null, status: 'ACTIVE', id: onlyTaskPeople },
      order: [['displayName', 'ASC']],
    });
  }
  const rows = [];
  for (const lead of leads) {
    const tree = new Set(await getSelfAndDescendantIds(lead.id));
    const totals = registerTotals(
      people.filter((p) => tree.has(Number(p.id))),
      daysByPerson,
      month.from,
      month.to,
    );
    if (totals.people === 0) continue;
    rows.push({
      lead: { id: Number(lead.id), displayName: lead.displayName },
      people: totals.people,
      expected: totals.expected,
      submitted: totals.submitted,
      missing: totals.missing,
      rate: totals.rate,
    });
  }
  return rows;
}

const CLOSED_SQL = `('${CLOSED_STATUSES.join("', '")}')`;

/** Tasks the viewer may see that count in reports: not waiting for approval and not rejected (D-125). */
function reportedTasks(scope, viewerEmployeeId) {
  const visible = visibleTasksCondition(scope, viewerEmployeeId, 't');
  return { ...visible, sql: `(${visible.sql} AND ${reportedTaskSql('t')})` };
}

const RESOLUTION_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Minutes (a DECIMAL string from AVG, or null) → hours with one decimal, or null when there were no tasks. */
const toHours = (minutes) => (minutes === null || minutes === undefined ? null : Math.round(Number(minutes) / 6) / 10);

/**
 * Tasks by status now, and the most urgent overdue ones — counted in the database with the same visibility
 * rule as task performance ("any time"), so each number equals that report filtered by status or overdue.
 */
async function taskOverview(auth) {
  const scope = await getTaskScope(auth);
  const visible = reportedTasks(scope, auth.employee.id);
  const now = new Date();
  const recentFrom = new Date(now.getTime() - RESOLUTION_DAYS * DAY_MS);
  const priorFrom = new Date(now.getTime() - 2 * RESOLUTION_DAYS * DAY_MS);
  const replacements = { ...visible.replacements, now, recentFrom, priorFrom };
  const select = (sql) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT });
  const [byStatusRows, [overdueRow], urgent, [resolutionRow]] = await Promise.all([
    select(`SELECT t.status, COUNT(*) AS n FROM tasks t WHERE ${visible.sql} GROUP BY t.status`),
    select(
      `SELECT COUNT(*) AS n FROM tasks t WHERE ${visible.sql} AND t.status NOT IN ${CLOSED_SQL} AND t.due_at < :now`,
    ),
    select(
      `SELECT t.id, t.task_no AS taskNo, t.title, t.priority, t.due_at AS dueAt,
              e.id AS assigneeId, e.display_name AS assigneeName, e.employee_code AS assigneeCode, e.status AS assigneeStatus
       FROM tasks t JOIN employees e ON e.id = t.assignee_employee_id
       WHERE ${visible.sql} AND t.status NOT IN ${CLOSED_SQL} AND t.due_at < :now
       ORDER BY FIELD(t.priority, 'CRITICAL', 'HIGH', 'MEDIUM', 'LOW'), t.due_at ASC, t.id ASC
       LIMIT 5`,
    ),
    // Stage 18E: average time from creation to completion, last 30 days against the 30 before (MySQL and MariaDB).
    select(
      `SELECT SUM(t.completed_at >= :recentFrom) AS recentCount,
              AVG(CASE WHEN t.completed_at >= :recentFrom THEN TIMESTAMPDIFF(MINUTE, t.created_at, t.completed_at) END) AS recentMinutes,
              AVG(CASE WHEN t.completed_at < :recentFrom THEN TIMESTAMPDIFF(MINUTE, t.created_at, t.completed_at) END) AS priorMinutes
       FROM tasks t WHERE ${visible.sql} AND t.status = 'COMPLETED' AND t.completed_at >= :priorFrom`,
    ),
  ]);
  const byStatus = Object.fromEntries(byStatusRows.map((r) => [r.status, Number(r.n)]));
  return {
    byStatus,
    open: Object.entries(byStatus)
      .filter(([status]) => isOpen(status))
      .reduce((sum, [, n]) => sum + n, 0),
    overdue: Number(overdueRow.n),
    resolution: {
      days: RESOLUTION_DAYS,
      completed: Number(resolutionRow.recentCount ?? 0),
      avgHours: toHours(resolutionRow.recentMinutes),
      priorAvgHours: toHours(resolutionRow.priorMinutes),
    },
    urgent: urgent.map((t) => ({
      id: Number(t.id),
      taskNo: t.taskNo,
      title: t.title,
      priority: t.priority,
      dueAt: t.dueAt,
      assignee: {
        id: Number(t.assigneeId),
        displayName: t.assigneeName,
        employeeCode: t.assigneeCode,
        status: t.assigneeStatus,
      },
    })),
  };
}

/**
 * Stage 21A/B — throughput for the Task Operations dashboard: the last 12 weeks (Monday–Sunday, the last one up to
 * today), per week the tasks CREATED, the tasks COMPLETED (each task once, by its completion time) and, of the
 * completed ones with a due date, how many were completed ON TIME (completed at or before the due time). Same
 * visibility as the task overview (reported tasks the viewer may see). Two read-only queries.
 */
export const THROUGHPUT_WEEKS = 12;
async function throughput(auth, today, calendar) {
  const scope = await getTaskScope(auth);
  const visible = reportedTasks(scope, auth.employee.id);
  const weeks = lastWeeks(today, THROUGHPUT_WEEKS).map((w) => ({
    ...w,
    ...resolvePeriod(calendar, { period: 'custom', ...w }),
  }));
  const replacements = { ...visible.replacements, startAt: weeks[0].startAt, endAt: weeks.at(-1).endAt };
  const select = (sql) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT });
  const [created, completed] = await Promise.all([
    select(
      `SELECT t.created_at AS at FROM tasks t WHERE ${visible.sql} AND t.created_at >= :startAt AND t.created_at < :endAt`,
    ),
    select(
      `SELECT t.completed_at AS at, t.due_at AS dueAt FROM tasks t
       WHERE ${visible.sql} AND t.status = 'COMPLETED' AND t.completed_at >= :startAt AND t.completed_at < :endAt`,
    ),
  ]);
  const inWeek = (week) => (row) => new Date(row.at) >= week.startAt && new Date(row.at) < week.endAt;
  return weeks.map((week) => {
    const done = completed.filter(inWeek(week));
    const withDue = done.filter((r) => r.dueAt);
    return {
      from: week.from,
      to: week.to,
      created: created.filter(inWeek(week)).length,
      completed: done.length,
      withDue: withDue.length,
      onTime: withDue.filter((r) => new Date(r.at) <= new Date(r.dueAt)).length,
    };
  });
}

/**
 * Active projects the caller may see, the ones needing attention first — counted in the database with the
 * same rules as project progress (only visible tasks; completion = completed ÷ not cancelled).
 */
async function projects(auth) {
  const scope = await getTaskScope(auth);
  const visibleProjects = visibleProjectsCondition(scope, 'p');
  const visibleTasks = reportedTasks(scope, auth.employee.id);
  const rows = await sequelize.query(
    `SELECT p.id, p.project_code AS projectCode, p.name, p.status, o.id AS ownerId, o.display_name AS ownerName,
            (SELECT COUNT(*) FROM project_members m WHERE m.project_id = p.id) AS members,
            COALESCE(SUM(t.status <> 'CANCELLED'), 0) AS tasks,
            COALESCE(SUM(t.status = 'COMPLETED'), 0) AS completed,
            COALESCE(SUM(t.status NOT IN ${CLOSED_SQL}), 0) AS open,
            COALESCE(SUM(t.status NOT IN ${CLOSED_SQL} AND t.due_at < :now), 0) AS overdue
     FROM projects p
     JOIN employees o ON o.id = p.owner_employee_id
     LEFT JOIN tasks t ON t.project_id = p.id AND ${visibleTasks.sql}
     WHERE ${visibleProjects.sql} AND p.archived_at IS NULL
     GROUP BY p.id, p.project_code, p.name, p.status, o.id, o.display_name`,
    {
      replacements: { ...visibleTasks.replacements, ...visibleProjects.replacements, now: new Date() },
      type: QueryTypes.SELECT,
    },
  );
  const list = rows.map((r) => ({
    project: {
      id: Number(r.id),
      projectCode: r.projectCode,
      name: r.name,
      status: r.status,
      archived: false,
      owner: { id: Number(r.ownerId), displayName: r.ownerName },
      members: Number(r.members),
    },
    tasks: Number(r.tasks),
    completed: Number(r.completed),
    completionPct: percent(Number(r.completed), Number(r.tasks)),
    open: Number(r.open),
    overdue: Number(r.overdue),
  }));
  list.sort((a, b) => b.overdue - a.overdue || b.open - a.open || a.project.name.localeCompare(b.project.name));
  return { total: list.length, top: list.slice(0, 5) };
}

export async function dashboard(auth) {
  const [calendar, policy] = await Promise.all([getCalendar(), getPolicy()]);
  if (!calendar) return { setup: false };
  const today = todayIn(calendar);
  const seesOthers = auth.role.dataScope !== 'SELF';
  const weeks = lastWeeks(today);
  // 8 weeks always reach back further than the start of this month, so one load covers the teams too.
  const month = { from: `${today.slice(0, 7)}-01`, to: today };
  const span = resolvePeriod(calendar, { period: 'custom', from: weeks[0].from, to: today });
  const people = await reportPeople(auth);
  const [daysByPerson, events] = await Promise.all([
    loadPeopleDays({ calendar, policy, people, period: span }),
    completionEvents(
      auth,
      people.map((p) => Number(p.id)),
      span,
    ),
  ]);
  const [projectBlock, taskBlock, teamRows, throughputWeeks] = await Promise.all([
    projects(auth),
    seesOthers ? taskOverview(auth) : null,
    seesOthers ? teams(auth, people, daysByPerson, month) : [],
    seesOthers ? throughput(auth, today, calendar) : null,
  ]);
  const weekly = trends(weeks, people, daysByPerson, events, calendar);
  return {
    setup: true,
    today,
    month,
    thisWeek: weekly.at(-1),
    trends: weekly,
    projects: projectBlock,
    tasks: taskBlock,
    teams: teamRows,
    throughput: throughputWeeks,
  };
}
