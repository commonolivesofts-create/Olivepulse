import { Op } from 'sequelize';
import { Employee } from '../../database/models/index.js';
import { addDays, weekdayIso } from '../../utils/workTime.js';
import { getCalendar } from '../dailyReports/policy.service.js';
import { todayIn } from '../dailyReports/workdays.js';
import { reportPeople } from './people.js';
import { resolvePeriod } from './period.js';
import { dailyCompliance } from './reports.service.js';
import { taskMetrics } from './taskMetrics.js';
import { isOpen, loadReportTasks } from './taskData.js';
import { projectProgress } from './work.reports.js';

/**
 * Role dashboards (spec 6.1, D-86). Every number comes from the same report functions as the report it
 * links to — the register, the work summary, task performance and project progress — with the same filters,
 * so a dashboard number and its report can never disagree (AC-12, MET-02).
 */

const WEEKS = 8;
const PRIORITY_RANK = { CRITICAL: 3, HIGH: 2, MEDIUM: 1, LOW: 0 };

/** The last 8 weeks (Monday–Sunday); the last one is this week, up to today. */
export function lastWeeks(today, count = WEEKS) {
  const monday = addDays(today, 1 - weekdayIso(today));
  return Array.from({ length: count }, (_, i) => {
    const from = addDays(monday, -7 * (count - 1 - i));
    const to = i === count - 1 ? today : addDays(from, 6);
    return { from, to };
  });
}

/** Weekly compliance (register totals) and completed tasks (work summary totals) for the caller's scope. */
async function trends(auth, calendar, today) {
  const people = await reportPeople(auth);
  const ids = people.map((p) => Number(p.id));
  const weeks = [];
  for (const week of lastWeeks(today)) {
    const query = { period: 'custom', from: week.from, to: week.to };
    const [register, tasks] = await Promise.all([
      dailyCompliance(auth, query),
      taskMetrics(auth, ids, resolvePeriod(calendar, query)),
    ]);
    const completed = [...tasks.values()].reduce((sum, own) => sum + own.completed.size, 0);
    weeks.push({ ...week, rate: register.totals.rate, expected: register.totals.expected, completed });
  }
  return weeks;
}

/**
 * Compliance this month per team (D-86): each person reporting to the caller with their own tree. An Admin at
 * the top of the tree without direct reports sees the top-level people instead.
 */
async function teams(auth) {
  let leads = await Employee.findAll({
    where: { managerEmployeeId: auth.employee.id, status: 'ACTIVE' },
    order: [['displayName', 'ASC']],
  });
  if (leads.length === 0 && auth.role.dataScope === 'ALL') {
    leads = await Employee.findAll({
      where: { managerEmployeeId: null, status: 'ACTIVE', id: { [Op.ne]: auth.employee.id } },
      order: [['displayName', 'ASC']],
    });
  }
  const rows = [];
  for (const lead of leads) {
    const register = await dailyCompliance(auth, { period: 'this_month', managerId: lead.id });
    if (!register.setup || register.totals.people === 0) continue;
    rows.push({
      lead: { id: Number(lead.id), displayName: lead.displayName },
      people: register.totals.people,
      expected: register.totals.expected,
      submitted: register.totals.submitted,
      missing: register.totals.missing,
      rate: register.totals.rate,
    });
  }
  return rows;
}

/** Tasks by status now, and the most urgent overdue ones (task performance, any time). */
async function taskOverview(auth) {
  const now = new Date();
  const tasks = await loadReportTasks(auth, {}, now);
  const byStatus = {};
  for (const task of tasks) byStatus[task.status] = (byStatus[task.status] ?? 0) + 1;
  const overdue = tasks.filter((t) => isOpen(t.status) && t.dueAt && t.dueAt < now);
  overdue.sort((a, b) => PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority] || a.dueAt - b.dueAt);
  return {
    byStatus,
    open: tasks.filter((t) => isOpen(t.status)).length,
    overdue: overdue.length,
    urgent: overdue.slice(0, 5).map((t) => ({
      id: t.id,
      taskNo: t.taskNo,
      title: t.title,
      priority: t.priority,
      dueAt: t.dueAt,
      assignee: t.assignee,
    })),
  };
}

/** Active projects the caller may see (project progress), the ones needing attention first. */
async function projects(auth) {
  const report = await projectProgress(auth, { archived: 'active', period: 'this_month' });
  const rows = [...report.rows].sort(
    (a, b) => b.overdue - a.overdue || b.open - a.open || a.project.name.localeCompare(b.project.name),
  );
  return {
    total: report.totals.projects,
    top: rows.slice(0, 5).map((r) => ({
      project: r.project,
      completionPct: r.completionPct,
      completed: r.completed,
      tasks: r.tasks,
      open: r.open,
      overdue: r.overdue,
    })),
  };
}

export async function dashboard(auth) {
  const calendar = await getCalendar();
  if (!calendar) return { setup: false };
  const today = todayIn(calendar);
  const seesOthers = auth.role.dataScope !== 'SELF';
  const [weekly, projectBlock, taskBlock, teamRows] = await Promise.all([
    trends(auth, calendar, today),
    projects(auth),
    seesOthers ? taskOverview(auth) : null,
    seesOthers ? teams(auth) : [],
  ]);
  return {
    setup: true,
    today,
    month: { from: `${today.slice(0, 7)}-01`, to: today },
    thisWeek: weekly.at(-1),
    trends: weekly,
    projects: projectBlock,
    tasks: taskBlock,
    teams: teamRows,
  };
}
