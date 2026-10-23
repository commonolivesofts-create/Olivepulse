import { QueryTypes } from 'sequelize';
import { sequelize } from '../../database/models/index.js';
import { AppError } from '../../utils/AppError.js';
import { getCalendar, getPolicy } from '../dailyReports/policy.service.js';
import { loadTasks, presentTaskRow } from '../tasks/tasks.repository.js';
import { csvDateTime } from './csv.js';
import { DAY_GROUPS, belongsInPeriod, countDays, loadPeopleDays, totalCounts } from './compliance.report.js';
import { presentPerson, reportPeople } from './people.js';
import { resolvePeriod } from './period.js';
import { taskMetrics } from './taskMetrics.js';

/**
 * The Stage 5A reports (6.2, D-75 … D-80). Each function returns ALL rows of the report for the caller's
 * scope and filters; the route sorts them, sends one page to the screen or every row as CSV, and the totals
 * are worked out from the same rows — so screen, totals and download always agree (AC-12).
 *
 * Shape: { setup, period, rows, totals?, sortColumns, defaultSort, csv: { filename, columns } }.
 */

const notFound = () => new AppError(404, 'NOT_FOUND', 'Employee not found.');
const personSort = { name: (r) => r.employee.displayName, id: (r) => r.employee.id };
const range = (period) => `${period.from}_${period.to}`;

async function context(query) {
  const [calendar, policy] = await Promise.all([getCalendar(), getPolicy()]);
  if (!calendar) return null;
  return { calendar, policy, period: resolvePeriod(calendar, query) };
}
const notSetUp = () => ({ setup: false, rows: [] });

/** Columns shared by both people reports (CSV). */
const personColumns = [
  { header: 'Employee code', value: (r) => r.employee.employeeCode },
  { header: 'Name', value: (r) => r.employee.displayName },
  { header: 'Manager', value: (r) => r.employee.manager?.displayName ?? '' },
  { header: 'Status', value: (r) => (r.employee.status === 'ACTIVE' ? 'Active' : 'Inactive') },
];
const percent = (rate) => (rate === null ? '' : rate);

// ---------- Daily submission register (D-77) ----------

export async function dailyCompliance(auth, query) {
  const ctx = await context(query);
  if (!ctx) return notSetUp();
  const people = await reportPeople(auth, query);
  const daysByPerson = await loadPeopleDays({ ...ctx, people });
  const rows = people
    .map((person) => ({ employee: presentPerson(person), ...countDays(daysByPerson.get(Number(person.id))) }))
    .filter((row, i) => belongsInPeriod(people[i], row));
  return {
    setup: true,
    period: ctx.period,
    rows,
    totals: totalCounts(rows),
    sortColumns: {
      ...personSort,
      expected: (r) => r.expected,
      submitted: (r) => r.submitted,
      onTime: (r) => r.onTime,
      late: (r) => r.late,
      missing: (r) => r.missing,
      excused: (r) => r.excused,
      exempt: (r) => r.exempt,
      rate: (r) => r.rate,
    },
    defaultSort: 'name',
    csv: {
      filename: `daily-submission-register_${range(ctx.period)}.csv`,
      columns: [
        ...personColumns,
        { header: 'Expected days', value: (r) => r.expected },
        { header: 'Submitted', value: (r) => r.submitted },
        { header: 'On time', value: (r) => r.onTime },
        { header: 'Late', value: (r) => r.late },
        { header: 'Missing', value: (r) => r.missing },
        { header: 'Due today', value: (r) => r.due },
        { header: 'Excused', value: (r) => r.excused },
        { header: 'Exempt (optional) days', value: (r) => r.exempt },
        { header: 'Compliance %', value: (r) => percent(r.rate) },
      ],
    },
  };
}

const STATE_LABELS = {
  SUBMITTED: 'Submitted',
  SUBMITTED_LATE: 'Submitted late',
  DUE: 'Due today',
  MISSING: 'Missing',
  EXCUSED: 'Excused',
  NON_WORKING: 'Day off',
  NOT_REQUIRED: 'Optional',
  BEFORE_START: 'Before start',
};

/** The days behind a register number (drill-down, D-80): one row per person and day. */
export async function dailyComplianceDays(auth, query) {
  const ctx = await context(query);
  if (!ctx) return notSetUp();
  const people = await reportPeople(auth, query);
  const daysByPerson = await loadPeopleDays({ ...ctx, people });
  const test = DAY_GROUPS[query.group ?? 'all'];
  const rows = people.flatMap((person) =>
    daysByPerson
      .get(Number(person.id))
      .filter(test)
      .map((day) => ({
        employee: presentPerson(person),
        date: day.date,
        state: day.state,
        expected: day.expected,
        saved: day.saved,
        kind: day.kind,
        holidayName: day.holidayName,
        excuse: day.excuse,
        report: day.report,
      })),
  );
  return {
    setup: true,
    period: ctx.period,
    rows,
    sortColumns: { ...personSort, date: (r) => r.date, state: (r) => STATE_LABELS[r.state] ?? r.state },
    defaultSort: 'date',
    defaultOrder: 'desc',
    csv: {
      filename: `daily-submission-days_${range(ctx.period)}.csv`,
      columns: [
        { header: 'Date', value: (r) => r.date },
        ...personColumns,
        { header: 'State', value: (r) => STATE_LABELS[r.state] ?? r.state },
        { header: 'Counted as expected', value: (r) => (r.expected ? 'Yes' : 'No') },
        { header: 'Excuse', value: (r) => r.excuse?.reasonCode ?? '' },
        {
          header: 'Submitted at',
          value: (r) => (r.report ? csvDateTime(r.report.submittedAt, ctx.calendar.timezone) : ''),
        },
        { header: 'Saved day', value: (r) => (r.saved ? 'Yes' : 'No (worked out live)') },
      ],
    },
  };
}

// ---------- Employee work summary (D-78) ----------

/** Minutes and blockers from submitted daily reports in the period, per employee. */
async function reportTotals(employeeIds, period) {
  if (employeeIds.length === 0) return { minutes: new Map(), blockers: new Map() };
  const replacements = { ids: employeeIds, from: period.from, to: period.to };
  const [minutes, blockers] = await Promise.all([
    sequelize.query(
      `SELECT r.employee_id AS id, SUM(e.minutes_spent) AS minutes, COUNT(e.minutes_spent) AS timed
       FROM daily_reports r JOIN daily_report_entries e ON e.daily_report_id = r.id
       WHERE r.status = 'SUBMITTED' AND r.employee_id IN (:ids) AND r.work_date BETWEEN :from AND :to
       GROUP BY r.employee_id`,
      { replacements, type: QueryTypes.SELECT },
    ),
    sequelize.query(
      `SELECT employee_id AS id, COUNT(*) AS n FROM daily_reports
       WHERE status = 'SUBMITTED' AND employee_id IN (:ids) AND work_date BETWEEN :from AND :to
         AND blockers IS NOT NULL AND TRIM(blockers) <> ''
       GROUP BY employee_id`,
      { replacements, type: QueryTypes.SELECT },
    ),
  ]);
  return {
    // No entry with a time at all = Unknown, never 0 (6.3).
    minutes: new Map(minutes.map((r) => [Number(r.id), Number(r.timed) > 0 ? Number(r.minutes) : null])),
    blockers: new Map(blockers.map((r) => [Number(r.id), Number(r.n)])),
  };
}

export async function workSummary(auth, query) {
  const ctx = await context(query);
  if (!ctx) return notSetUp();
  const people = await reportPeople(auth, query);
  const ids = people.map((p) => Number(p.id));
  const [daysByPerson, tasks, totals] = await Promise.all([
    loadPeopleDays({ ...ctx, people }),
    taskMetrics(auth, ids, ctx.period),
    reportTotals(ids, ctx.period),
  ]);
  const rows = [];
  for (const person of people) {
    const id = Number(person.id);
    const compliance = countDays(daysByPerson.get(id));
    const own = tasks.get(id);
    const row = {
      employee: presentPerson(person),
      assigned: own.assigned.size,
      completed: own.completed.size,
      overdue: own.overdue.size,
      loggedMinutes: totals.minutes.get(id) ?? null,
      blockers: totals.blockers.get(id) ?? 0,
      expected: compliance.expected,
      submitted: compliance.submitted,
      late: compliance.late,
      missing: compliance.missing,
      due: compliance.due,
      rate: compliance.rate,
      liveDays: compliance.liveDays,
    };
    const busy = row.assigned || row.completed || row.overdue || row.loggedMinutes !== null || row.blockers;
    if (busy || belongsInPeriod(person, compliance)) rows.push(row);
  }
  const sum = (key) => rows.reduce((total, row) => total + (row[key] ?? 0), 0);
  const timed = rows.filter((r) => r.loggedMinutes !== null);
  return {
    setup: true,
    period: ctx.period,
    rows,
    totals: {
      people: rows.length,
      assigned: sum('assigned'),
      completed: sum('completed'),
      overdue: sum('overdue'),
      loggedMinutes: timed.length ? sum('loggedMinutes') : null,
      blockers: sum('blockers'),
      ...totalCounts(rows),
    },
    sortColumns: {
      ...personSort,
      assigned: (r) => r.assigned,
      completed: (r) => r.completed,
      overdue: (r) => r.overdue,
      loggedMinutes: (r) => r.loggedMinutes,
      blockers: (r) => r.blockers,
      missing: (r) => r.missing,
      rate: (r) => r.rate,
    },
    defaultSort: 'name',
    csv: {
      filename: `employee-work-summary_${range(ctx.period)}.csv`,
      columns: [
        ...personColumns,
        { header: 'Tasks assigned', value: (r) => r.assigned },
        { header: 'Tasks completed', value: (r) => r.completed },
        { header: 'Tasks overdue (end of period)', value: (r) => r.overdue },
        { header: 'Logged minutes (self-reported)', value: (r) => r.loggedMinutes ?? 'Unknown' },
        { header: 'Reports with blockers', value: (r) => r.blockers },
        { header: 'Expected days', value: (r) => r.expected },
        { header: 'Submitted', value: (r) => r.submitted },
        { header: 'Late', value: (r) => r.late },
        { header: 'Missing', value: (r) => r.missing },
        { header: 'Compliance %', value: (r) => percent(r.rate) },
      ],
    },
  };
}

/** One person, if the caller may see them in reports; otherwise 404 (no hint that the person exists). */
async function personInScope(auth, employeeId) {
  const [person] = await reportPeople(auth, { employeeId });
  if (!person) throw notFound();
  return person;
}

export const TASK_KINDS = ['assigned', 'completed', 'overdue'];

/** The tasks behind a work-summary number (drill-down). */
export async function personTasks(auth, employeeId, query) {
  const ctx = await context(query);
  if (!ctx) return notSetUp();
  const person = await personInScope(auth, employeeId);
  const ids = [...(await taskMetrics(auth, [Number(person.id)], ctx.period)).get(Number(person.id))[query.kind]];
  const now = new Date();
  const rows = (await loadTasks(ids)).map((task) => presentTaskRow(task, now));
  return {
    setup: true,
    period: ctx.period,
    employee: presentPerson(person),
    rows,
    sortColumns: {
      name: (r) => r.title,
      id: (r) => r.id,
      taskNo: (r) => r.id,
      dueAt: (r) => (r.dueAt ? new Date(r.dueAt).getTime() : null),
      status: (r) => r.status,
    },
    defaultSort: 'taskNo',
    defaultOrder: 'desc',
    csv: {
      filename: `tasks-${query.kind}-${person.employeeCode}_${range(ctx.period)}.csv`,
      columns: [
        { header: 'Task', value: (r) => r.taskNo },
        { header: 'Title', value: (r) => r.title },
        { header: 'Status', value: (r) => r.status },
        { header: 'Priority', value: (r) => r.priority },
        { header: 'Assigned by', value: (r) => r.assignedBy?.displayName ?? '' },
        { header: 'Project', value: (r) => (r.project ? `${r.project.projectCode} ${r.project.name}` : '') },
        { header: 'Due', value: (r) => csvDateTime(r.dueAt, ctx.calendar.timezone) },
        { header: 'Completed', value: (r) => csvDateTime(r.completedAt, ctx.calendar.timezone) },
      ],
    },
  };
}

/** Submitted reports with blockers (drill-down). The text is shown only to people who may read the report. */
export async function personBlockers(auth, employeeId, query) {
  const ctx = await context(query);
  if (!ctx) return notSetUp();
  const person = await personInScope(auth, employeeId);
  const mayRead = Number(person.id) === Number(auth.employee.id) || auth.permissions.has('daily_reports.view');
  const reports = await sequelize.query(
    `SELECT id, DATE_FORMAT(work_date, '%Y-%m-%d') AS workDate, blockers, submitted_at AS submittedAt FROM daily_reports
     WHERE status = 'SUBMITTED' AND employee_id = :id AND work_date BETWEEN :from AND :to
       AND blockers IS NOT NULL AND TRIM(blockers) <> ''`,
    { replacements: { id: person.id, from: ctx.period.from, to: ctx.period.to }, type: QueryTypes.SELECT },
  );
  const rows = reports.map((r) => ({
    id: Number(r.id),
    date: r.workDate,
    blockers: mayRead ? r.blockers : null,
    submittedAt: r.submittedAt,
  }));
  return {
    setup: true,
    period: ctx.period,
    employee: presentPerson(person),
    canReadReports: mayRead,
    rows,
    sortColumns: { name: (r) => r.date, id: (r) => r.id, date: (r) => r.date },
    defaultSort: 'date',
    defaultOrder: 'desc',
    csv: {
      filename: `blockers-${person.employeeCode}_${range(ctx.period)}.csv`,
      columns: [
        { header: 'Date', value: (r) => r.date },
        { header: 'Blockers', value: (r) => r.blockers ?? '(not visible to you)' },
      ],
    },
  };
}
