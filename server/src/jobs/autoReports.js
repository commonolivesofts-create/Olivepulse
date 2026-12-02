import { QueryTypes } from 'sequelize';
import {
  sequelize,
  DailyReport,
  DailyReportEntry,
  DailyReportException,
  Employee,
  Task,
  TaskStatusHistory,
} from '../database/models/index.js';
import { MAX_ENTRIES } from '../database/models/dailyReports.js';
import { recordAudit } from '../services/audit.service.js';
import { getTaskPeopleIds } from '../services/scope.service.js';
import { addDays, zonedToUtc } from '../utils/workTime.js';
import { buildAutoEntries, capDay, fillWorkday } from '../modules/dailyReports/autofill.js';
import { dayInfo, employeeContext, loadDayRecords } from '../modules/dailyReports/compliance.js';
import { getCalendar, getPolicy } from '../modules/dailyReports/policy.service.js';
import { cutoffFor, todayIn } from '../modules/dailyReports/workdays.js';

/**
 * Auto-fill and auto-submit of daily reports (decisions D-142 … D-147), run by the worker.
 *
 *  - From the auto-fill time (Admin setting) on an expected day, the employee's report is filled once from their
 *    tasks (a draft with AUTO entries). Entries they already wrote are kept; tasks already in it are not repeated.
 *  - At the cutoff, a draft with content is submitted as AUTO and on time. An empty day stays Missing.
 *
 * Runs before the reminders and the saving of finished days, so a day is submitted before it can be saved as
 * Missing. Looks back two days, like the reminders, so a stopped worker catches up (still on time: the report
 * counts as submitted at the cutoff). Nothing runs while no cutoff is set (D-2).
 */
export async function runAutoReports({ now = new Date() } = {}) {
  const [calendar, policy] = await Promise.all([getCalendar(), getPolicy()]);
  if (!calendar || !policy.cutoffTime) return { filled: 0, submitted: 0 };

  const today = todayIn(calendar, now);
  const dates = [addDays(today, -2), addDays(today, -1), today];
  // Only active Task Operations people send daily updates (product owner, 2026-12-02).
  const taskPeople = await getTaskPeopleIds({ activeOnly: true });
  const employees = await Employee.findAll({ where: { id: taskPeople.length ? taskPeople : [0] } });
  const records = await loadDayRecords(
    employees.map((e) => Number(e.id)),
    dates[0],
    today,
  );
  let filled = 0;
  let submitted = 0;

  for (const employee of employees) {
    const ctx = employeeContext(calendar, policy, employee);
    const own = records.get(Number(employee.id));
    for (const date of dates) {
      if (own.frozen.get(date)) continue; // a finished, saved day never changes here
      const report = own.reports.get(date);
      if (report?.status === 'SUBMITTED') continue;
      const day = dayInfo(ctx, date, report, own.exceptions.get(date), { now });
      if (day.state !== 'DUE' && day.state !== 'MISSING') continue; // not expected: holiday, leave, not required …

      // Never later than the deadline: a report filled after it would be submitted with a back-dated time.
      const fillTime =
        policy.autofillTime && policy.autofillTime < policy.cutoffTime ? policy.autofillTime : policy.cutoffTime;
      const fillAt = zonedToUtc(date, fillTime, calendar.timezone);
      if (now >= fillAt)
        filled += Number(await autofill({ employee, date, calendar, workdayMinutes: policy.workdayMinutes ?? 480 }));

      const cutoff = cutoffFor(policy, calendar, date);
      if (policy.autoSubmitEnabled !== false && now >= cutoff) {
        submitted += Number(await autoSubmit({ employee, date, cutoff, policy }));
      }
    }
  }
  return { filled, submitted };
}

/** The latest reason each blocked task was blocked with (there is no "blocked reason" column). */
async function blockedReasons(taskIds, transaction) {
  if (taskIds.length === 0) return new Map();
  const rows = await TaskStatusHistory.findAll({
    where: { taskId: taskIds, toStatus: 'BLOCKED' },
    order: [['changedAt', 'ASC']],
    transaction,
  });
  return new Map(rows.filter((r) => r.reason).map((r) => [Number(r.taskId), r.reason]));
}

/**
 * Time the employee reported on each task on earlier days: Map<taskId, { minutes, days }> (D-145, rules 1 and 2).
 */
async function reportedBefore(employeeId, date, transaction) {
  const rows = await sequelize.query(
    `SELECT e.task_id AS taskId, SUM(e.minutes_spent) AS minutes, COUNT(DISTINCT r.work_date) AS days
     FROM daily_report_entries e JOIN daily_reports r ON r.id = e.daily_report_id
     WHERE r.employee_id = :employeeId AND r.work_date < :date AND e.task_id IS NOT NULL
       AND e.minutes_spent IS NOT NULL
     GROUP BY e.task_id`,
    { replacements: { employeeId, date }, type: QueryTypes.SELECT, transaction },
  );
  return new Map(rows.map((r) => [Number(r.taskId), { minutes: Number(r.minutes), days: Number(r.days) }]));
}

/** Fills one report once (D-143 … D-146). Returns true when it was filled. */
async function autofill({ employee, date, calendar, workdayMinutes }) {
  return sequelize.transaction(async (transaction) => {
    const report = await DailyReport.findOne({
      where: { employeeId: employee.id, workDate: date },
      include: [{ model: DailyReportEntry, as: 'entries' }],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (report && (report.autoFilledAt || report.status === 'SUBMITTED' || report.noWorkReason !== null)) return false;

    // Only the employee's own tasks — every copy of a group task belongs to one assignee (D-115).
    const tasks = await Task.findAll({ where: { assigneeEmployeeId: employee.id }, transaction });
    const blocked = await blockedReasons(
      tasks.filter((t) => t.status === 'BLOCKED').map((t) => Number(t.id)),
      transaction,
    );
    const excusedRows = await DailyReportException.findAll({
      where: { employeeId: employee.id },
      attributes: ['workDate'],
      transaction,
    });
    const existing = report?.entries ?? [];
    const history = await reportedBefore(employee.id, date, transaction);
    const { entries, blockers } = buildAutoEntries({
      history,
      workdayMinutes,
      alreadyMinutes: existing.reduce((sum, e) => sum + (e.minutesSpent ?? 0), 0),
      tasks: tasks.map((t) => ({ ...t.get({ plain: true }), blockedReason: blocked.get(Number(t.id)) ?? null })),
      date,
      calendar,
      excused: new Set(excusedRows.map((r) => r.workDate)),
      skipTaskIds: new Set(existing.filter((e) => e.taskId).map((e) => Number(e.taskId))),
      room: MAX_ENTRIES - existing.length,
    });
    if (entries.length === 0 && !report) return false; // nothing to say: the day stays Due, then Missing

    const already = existing.reduce((sum, e) => sum + (e.minutesSpent ?? 0), 0);
    const blockerText = blockers.length ? blockers.join('\n') : null;
    const target =
      report ??
      (await DailyReport.create({ employeeId: employee.id, workDate: date, blockers: blockerText }, { transaction }));
    const tasksById = new Map(tasks.map((t) => [Number(t.id), t]));
    await DailyReportEntry.bulkCreate(
      capDay(entries, already).map((entry, i) => ({
        ...entry,
        projectId: tasksById.get(entry.taskId)?.projectId ?? null,
        sortOrder: existing.length + i,
        source: 'AUTO',
        dailyReportId: target.id,
      })),
      { transaction },
    );
    await target.update(
      { autoFilledAt: new Date(), ...(report && !report.blockers && blockerText ? { blockers: blockerText } : {}) },
      { transaction },
    );
    return true;
  });
}

/** Submits a draft with content at the cutoff (D-147). An empty draft is left: the day is Missing. */
async function autoSubmit({ employee, date, cutoff, policy }) {
  return sequelize.transaction(async (transaction) => {
    const report = await DailyReport.findOne({
      where: { employeeId: employee.id, workDate: date, status: 'DRAFT' },
      include: [{ model: DailyReportEntry, as: 'entries' }],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!report) return false;
    // Auto lines still without a time (e.g. filled before times were calculated) get a share of the workday, so the
    // "time required" rule does not stop them. Lines the employee wrote are never changed.
    const blank = report.entries.filter((e) => e.source === 'AUTO' && e.minutesSpent === null);
    if (blank.length > 0) {
      const known = report.entries.reduce((sum, e) => sum + (e.minutesSpent ?? 0), 0);
      const filled = fillWorkday(
        blank.map((e) => ({ id: e.id, minutesSpent: null, progressNote: e.progressNote ?? '' })),
        policy.workdayMinutes ?? 480,
        known,
      );
      for (const f of filled) {
        await DailyReportEntry.update(
          { minutesSpent: f.minutesSpent, progressNote: f.progressNote },
          { where: { id: f.id }, transaction },
        );
      }
      await report.reload({ include: [{ model: DailyReportEntry, as: 'entries' }], transaction });
    }
    if (!submittable(report, policy)) return false;
    await report.update(
      {
        status: 'SUBMITTED',
        submitSource: 'AUTO',
        submittedAt: cutoff,
        firstSubmittedAt: cutoff,
        cutoffAt: cutoff,
        isLate: false,
      },
      { transaction },
    );
    await recordAudit(
      {
        actorUserId: null,
        action: 'DAILY_REPORT_AUTO_SUBMITTED',
        resourceType: 'daily_report',
        resourceId: report.id,
        newValue: { workDate: date, employeeId: Number(employee.id) },
      },
      transaction,
    );
    return true;
  });
}

/** The same content rules as a manual submit (DAY-004). */
function submittable(report, policy) {
  if (report.noWorkReason) return report.entries.length === 0;
  if (report.entries.length === 0) return false;
  return report.entries.every(
    (e) => e.description.trim() !== '' && (!policy.requireMinutes || e.minutesSpent !== null),
  );
}
