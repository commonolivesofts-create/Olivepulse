import { QueryTypes } from 'sequelize';
import { sequelize } from '../../database/models/index.js';
import { getEmployeeScope } from '../../services/scope.service.js';
import { zonedToUtc, addDays } from '../../utils/workTime.js';
import { getCalendar } from '../dailyReports/policy.service.js';
import { visibleProjectsCondition } from '../projects/projects.repository.js';
import { csvDateTime } from './csv.js';
import { presentPerson, reportPeople } from './people.js';
import { resolvePeriod } from './period.js';
import { taskMetrics } from './taskMetrics.js';
import { isOpen, loadReportTasks, median, percent, statusHistory } from './taskData.js';

/**
 * Stage 5B reports (6.2, D-81 … D-83): task performance, project progress and team capacity. Same contract
 * as the 5A reports (reports.service.js): all rows for the caller's scope and filters, sorted and paged by
 * the route, with totals from the same rows and a CSV of the same rows.
 */

const MINUTE = 60000;
const range = (period) => `${period.from}_${period.to}`;
const notSetUp = () => ({ setup: false, rows: [] });

async function context(query) {
  const calendar = await getCalendar();
  if (!calendar) return null;
  return { calendar, period: resolvePeriod(calendar, query) };
}

/** The assignees a people filter (manager / person) allows, or undefined for "everyone you may see". */
async function assigneeFilter(auth, query) {
  if (!query.managerId && !query.employeeId) return undefined;
  return (await reportPeople(auth, query)).map((p) => Number(p.id));
}

const dueRange = (calendar, query) => ({
  dueFrom: query.dueFrom ? zonedToUtc(query.dueFrom, '00:00', calendar.timezone) : undefined,
  dueTo: query.dueTo ? zonedToUtc(addDays(query.dueTo, 1), '00:00', calendar.timezone) : undefined,
});

// ---------- Task performance (D-81) ----------

/**
 * What the history says about one task: first time it went to In progress, its last status change, how often
 * it was reopened, and its last completion inside the period.
 */
function taskFacts(task, moves, period, now) {
  const firstStart = moves.find((m) => m.toStatus === 'IN_PROGRESS')?.changedAt ?? null;
  const lastChange = moves.at(-1)?.changedAt ?? task.createdAt;
  const reopens = moves.filter((m) => m.fromStatus === 'COMPLETED').length;
  const completion = moves.findLast(
    (m) => m.toStatus === 'COMPLETED' && m.changedAt >= period.startAt && m.changedAt < period.endAt,
  );
  const completedAt = task.status === 'COMPLETED' ? task.completedAt : null;
  return {
    // 6.3: completed minus start of work; unavailable (null) when it never was In progress.
    cycleMinutes:
      completedAt && firstStart && firstStart <= completedAt ? Math.round((completedAt - firstStart) / MINUTE) : null,
    agingMinutes: isOpen(task.status) ? Math.round((now - lastChange) / MINUTE) : null,
    reopens,
    completedInPeriod: Boolean(completion),
    onTime: completion && task.dueAt ? completion.changedAt <= task.dueAt : null,
    lastChange,
  };
}

export async function taskPerformance(auth, query) {
  const ctx = await context(query);
  if (!ctx) return notSetUp();
  const { period } = ctx;
  const now = new Date();
  const tasks = await loadReportTasks(
    auth,
    {
      projectId: query.projectId,
      assigneeIds: await assigneeFilter(auth, query),
      status: query.status,
      priority: query.priority,
      due: query.due,
      estimate: query.estimate,
      activeIn: query.when === 'any' ? undefined : period,
      ...dueRange(ctx.calendar, query),
    },
    now,
  );
  const history = await statusHistory(tasks.map((t) => t.id));
  const rows = [];
  for (const task of tasks) {
    const facts = taskFacts(task, history.get(task.id), period, now);
    // "Active in the period" (default): created before it ended, and not closed before it started.
    if (query.when !== 'any') {
      if (task.createdAt >= period.endAt) continue;
      if (!isOpen(task.status) && facts.lastChange < period.startAt) continue;
    }
    const overdue = isOpen(task.status) && Boolean(task.dueAt) && task.dueAt < now;
    rows.push({ ...task, ...facts, overdue, lastChange: undefined });
  }

  const completed = rows.filter((r) => r.completedInPeriod);
  const withDue = completed.filter((r) => r.onTime !== null);
  const open = rows.filter((r) => isOpen(r.status));
  return {
    setup: true,
    period,
    rows,
    totals: {
      tasks: rows.length,
      open: open.length,
      completedInPeriod: completed.length,
      onTimeRate: percent(withDue.filter((r) => r.onTime).length, withDue.length),
      completedWithDue: withDue.length,
      medianCycleMinutes: median(rows.map((r) => r.cycleMinutes).filter((v) => v !== null)),
      cycleUnavailable: rows.filter((r) => r.status === 'COMPLETED' && r.cycleMinutes === null).length,
      medianAgingMinutes: median(open.map((r) => r.agingMinutes)),
      reopens: rows.reduce((sum, r) => sum + r.reopens, 0),
    },
    sortColumns: {
      name: (r) => r.title,
      id: (r) => r.id,
      taskNo: (r) => r.id,
      status: (r) => r.status,
      priority: (r) => ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].indexOf(r.priority),
      dueAt: (r) => (r.dueAt ? r.dueAt.getTime() : null),
      cycle: (r) => r.cycleMinutes,
      aging: (r) => r.agingMinutes,
      reopens: (r) => r.reopens,
    },
    defaultSort: 'taskNo',
    defaultOrder: 'desc',
    csv: {
      filename: `task-performance_${range(period)}.csv`,
      columns: [
        { header: 'Task', value: (r) => r.taskNo },
        { header: 'Title', value: (r) => r.title },
        { header: 'Project', value: (r) => (r.project ? `${r.project.projectCode} ${r.project.name}` : '') },
        { header: 'Assignee', value: (r) => r.assignee.displayName },
        // D-125: the approver of an approved task, otherwise its creator.
        { header: 'Assigned by', value: (r) => r.assignedBy ?? '' },
        { header: 'Status', value: (r) => r.status },
        { header: 'Priority', value: (r) => r.priority },
        { header: 'Due', value: (r) => csvDateTime(r.dueAt, ctx.calendar.timezone) },
        { header: 'Completed', value: (r) => csvDateTime(r.completedAt, ctx.calendar.timezone) },
        { header: 'Completed in period', value: (r) => (r.completedInPeriod ? 'Yes' : 'No') },
        { header: 'On time', value: (r) => (r.onTime === null ? '' : r.onTime ? 'Yes' : 'No') },
        {
          header: 'Cycle time (hours)',
          value: (r) => (r.cycleMinutes === null ? 'Unavailable' : Math.round(r.cycleMinutes / 6) / 10),
        },
        {
          header: 'In current status (hours)',
          value: (r) => (r.agingMinutes === null ? '' : Math.round(r.agingMinutes / 6) / 10),
        },
        { header: 'Times reopened', value: (r) => r.reopens },
      ],
    },
  };
}

// ---------- Project progress (D-82) ----------

async function visibleProjects(auth, query) {
  const scope = await getEmployeeScope(auth);
  const visible = visibleProjectsCondition(scope, 'p');
  const conditions = [visible.sql];
  const replacements = { ...visible.replacements };
  if (query.projectId && query.projectId !== 'none') {
    conditions.push('p.id = :projectId');
    replacements.projectId = query.projectId;
  }
  if (query.ownerId) {
    conditions.push('p.owner_employee_id = :ownerId');
    replacements.ownerId = query.ownerId;
  }
  if (query.memberId) {
    conditions.push('EXISTS (SELECT 1 FROM project_members m WHERE m.project_id = p.id AND m.employee_id = :memberId)');
    replacements.memberId = query.memberId;
  }
  if (query.archived !== 'all')
    conditions.push(query.archived === 'archived' ? 'p.archived_at IS NOT NULL' : 'p.archived_at IS NULL');
  return sequelize.query(
    `SELECT p.id, p.project_code AS projectCode, p.name, p.status, p.archived_at AS archivedAt, p.due_on AS dueOn,
            o.id AS ownerId, o.display_name AS ownerName,
            (SELECT COUNT(*) FROM project_members m WHERE m.project_id = p.id) AS members
     FROM projects p JOIN employees o ON o.id = p.owner_employee_id
     WHERE ${conditions.join(' AND ')}`,
    { replacements, type: QueryTypes.SELECT },
  );
}

export async function projectProgress(auth, query) {
  const ctx = await context(query);
  if (!ctx) return notSetUp();
  const { period } = ctx;
  const now = new Date();
  const projects = await visibleProjects(auth, query);
  const tasks = await loadReportTasks(auth, { projectIds: projects.map((p) => Number(p.id)) }, now);
  const history = await statusHistory(tasks.map((t) => t.id));
  const byProject = new Map(projects.map((p) => [Number(p.id), []]));
  for (const task of tasks) byProject.get(task.project.id)?.push(task);

  const rows = projects.map((p) => {
    const own = byProject.get(Number(p.id));
    const counted = own.filter((t) => t.status !== 'CANCELLED');
    const open = own.filter((t) => isOpen(t.status));
    const statusMix = Object.fromEntries(
      ['TODO', 'IN_PROGRESS', 'BLOCKED', 'IN_REVIEW', 'COMPLETED', 'CANCELLED'].map((s) => [
        s,
        own.filter((t) => t.status === s).length,
      ]),
    );
    const completedInPeriod = own.filter((t) =>
      history
        .get(t.id)
        .some((m) => m.toStatus === 'COMPLETED' && m.changedAt >= period.startAt && m.changedAt < period.endAt),
    ).length;
    return {
      project: {
        id: Number(p.id),
        projectCode: p.projectCode,
        name: p.name,
        status: p.status,
        archived: p.archivedAt !== null,
        owner: { id: Number(p.ownerId), displayName: p.ownerName },
        members: Number(p.members),
      },
      tasks: counted.length,
      completed: statusMix.COMPLETED,
      completionPct: percent(statusMix.COMPLETED, counted.length),
      statusMix,
      open: open.length,
      overdue: open.filter((t) => t.dueAt && t.dueAt < now).length,
      dueSoon: open.filter((t) => t.dueAt && t.dueAt >= now && t.dueAt - now < 7 * 86400000).length,
      remainingMinutes: open.reduce((sum, t) => sum + (t.estimatedMinutes ?? 0), 0),
      unestimated: open.filter((t) => t.estimatedMinutes === null).length,
      completedInPeriod,
      createdInPeriod: own.filter((t) => t.createdAt >= period.startAt && t.createdAt < period.endAt).length,
    };
  });
  const sum = (key) => rows.reduce((total, row) => total + row[key], 0);
  return {
    setup: true,
    period,
    rows,
    totals: {
      projects: rows.length,
      tasks: sum('tasks'),
      completed: sum('completed'),
      completionPct: percent(sum('completed'), sum('tasks')),
      open: sum('open'),
      overdue: sum('overdue'),
      dueSoon: sum('dueSoon'),
      remainingMinutes: sum('remainingMinutes'),
      unestimated: sum('unestimated'),
      completedInPeriod: sum('completedInPeriod'),
    },
    sortColumns: {
      name: (r) => r.project.name,
      id: (r) => r.project.id,
      completionPct: (r) => r.completionPct,
      open: (r) => r.open,
      overdue: (r) => r.overdue,
      dueSoon: (r) => r.dueSoon,
      remaining: (r) => r.remainingMinutes,
      completedInPeriod: (r) => r.completedInPeriod,
    },
    defaultSort: 'name',
    csv: {
      filename: `project-progress_${range(period)}.csv`,
      columns: [
        { header: 'Project', value: (r) => r.project.projectCode },
        { header: 'Name', value: (r) => r.project.name },
        { header: 'Owner', value: (r) => r.project.owner.displayName },
        { header: 'Archived', value: (r) => (r.project.archived ? 'Yes' : 'No') },
        { header: 'Tasks (not cancelled)', value: (r) => r.tasks },
        { header: 'Completed', value: (r) => r.completed },
        { header: 'Completion %', value: (r) => r.completionPct ?? '' },
        ...['TODO', 'IN_PROGRESS', 'BLOCKED', 'IN_REVIEW', 'CANCELLED'].map((s) => ({
          header: s,
          value: (r) => r.statusMix[s],
        })),
        { header: 'Overdue', value: (r) => r.overdue },
        { header: 'Due in 7 days', value: (r) => r.dueSoon },
        { header: 'Remaining estimate (hours)', value: (r) => Math.round(r.remainingMinutes / 6) / 10 },
        { header: 'Open tasks without estimate', value: (r) => r.unestimated },
        { header: 'Completed in period', value: (r) => r.completedInPeriod },
      ],
    },
  };
}

/** Projects the caller may see, for the report filters (also archived ones). */
export async function projectOptions(auth) {
  const rows = await visibleProjects(auth, { archived: 'all' });
  return rows
    .map((p) => ({ id: Number(p.id), projectCode: p.projectCode, name: p.name, archived: p.archivedAt !== null }))
    .sort((a, b) => a.projectCode.localeCompare(b.projectCode));
}

// ---------- Team capacity signal (D-83) ----------

export async function teamCapacity(auth, query) {
  const ctx = await context(query);
  if (!ctx) return notSetUp();
  const now = new Date();
  const people = await reportPeople(auth, query);
  const ids = people.map((p) => Number(p.id));
  const [open, assigned] = await Promise.all([
    loadReportTasks(auth, { assigneeIds: ids, status: 'open' }, now),
    taskMetrics(auth, ids, ctx.period),
  ]);
  const byPerson = new Map(ids.map((id) => [id, []]));
  for (const task of open) byPerson.get(task.assignee.id)?.push(task);

  const rows = people
    .map((person) => {
      const own = byPerson.get(Number(person.id));
      return {
        employee: presentPerson(person),
        open: own.length,
        blocked: own.filter((t) => t.status === 'BLOCKED').length,
        overdue: own.filter((t) => t.dueAt && t.dueAt < now).length,
        dueSoon: own.filter((t) => t.dueAt && t.dueAt >= now && t.dueAt - now < 7 * 86400000).length,
        estimatedMinutes: own.reduce((sum, t) => sum + (t.estimatedMinutes ?? 0), 0),
        unestimated: own.filter((t) => t.estimatedMinutes === null).length,
        assignedInPeriod: assigned.get(Number(person.id)).assigned.size,
      };
    })
    .filter((row) => row.employee.status === 'ACTIVE' || row.open > 0);
  const totalOpen = rows.reduce((sum, row) => sum + row.open, 0);
  for (const row of rows) row.share = percent(row.open, totalOpen);
  const sum = (key) => rows.reduce((total, row) => total + row[key], 0);
  return {
    setup: true,
    period: ctx.period,
    rows,
    totals: {
      people: rows.length,
      open: totalOpen,
      blocked: sum('blocked'),
      overdue: sum('overdue'),
      dueSoon: sum('dueSoon'),
      estimatedMinutes: sum('estimatedMinutes'),
      unestimated: sum('unestimated'),
      assignedInPeriod: sum('assignedInPeriod'),
    },
    sortColumns: {
      name: (r) => r.employee.displayName,
      id: (r) => r.employee.id,
      open: (r) => r.open,
      blocked: (r) => r.blocked,
      overdue: (r) => r.overdue,
      dueSoon: (r) => r.dueSoon,
      estimated: (r) => r.estimatedMinutes,
      share: (r) => r.share,
      assigned: (r) => r.assignedInPeriod,
    },
    defaultSort: 'name',
    csv: {
      filename: `team-capacity_${range(ctx.period)}.csv`,
      columns: [
        { header: 'Employee code', value: (r) => r.employee.employeeCode },
        { header: 'Name', value: (r) => r.employee.displayName },
        { header: 'Manager', value: (r) => r.employee.manager?.displayName ?? '' },
        { header: 'Open tasks', value: (r) => r.open },
        { header: 'Blocked', value: (r) => r.blocked },
        { header: 'Overdue', value: (r) => r.overdue },
        { header: 'Due in 7 days', value: (r) => r.dueSoon },
        { header: 'Estimated open work (hours)', value: (r) => Math.round(r.estimatedMinutes / 6) / 10 },
        { header: 'Open tasks without estimate', value: (r) => r.unestimated },
        { header: 'Share of open tasks %', value: (r) => r.share ?? '' },
        { header: 'Assigned in period', value: (r) => r.assignedInPeriod },
      ],
    },
  };
}
