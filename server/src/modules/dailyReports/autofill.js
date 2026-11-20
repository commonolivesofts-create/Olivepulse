import { INACTIVE_STATUSES } from '../../database/models/tasks.js';
import { MAX_DAY_MINUTES, MAX_ENTRIES } from '../../database/models/dailyReports.js';
import { datesBetween, localDate } from '../../utils/workTime.js';
import { isWorkingDay } from './workdays.js';

/**
 * Pure rules for the daily report auto-fill (decisions D-142 … D-147). No database access.
 *
 * task = { id, title, status, startOn, dueAt, estimatedMinutes, createdAt, completedAt, blockedReason? }
 */

const MAX_SPLIT_DAYS = 366;

/** Which of the employee's tasks belong in the report for `date` (D-143). */
export function pickTasks(tasks, date, timeZone) {
  const local = (instant) => (instant ? localDate(new Date(instant), timeZone) : null);
  return tasks.filter((task) => {
    if (task.status === 'COMPLETED') return local(task.completedAt) === date;
    if (INACTIVE_STATUSES.includes(task.status)) return false; // cancelled, rejected, waiting for approval
    const start = task.startOn ?? local(task.createdAt);
    if (start > date) return false; // planned for later
    if (local(task.createdAt) === date) return true; // created or given today
    return task.status === 'IN_PROGRESS' || task.status === 'IN_REVIEW' || task.status === 'BLOCKED';
  });
}

/**
 * The days a task is spread over: working days from its start to its due date, without excused days.
 * @param {Set<string>} excused dates the employee was excused (leave, sick …)
 */
export function taskWorkDays(task, calendar, excused) {
  const start = task.startOn ?? localDate(new Date(task.createdAt), calendar.timezone);
  const end = task.dueAt ? localDate(new Date(task.dueAt), calendar.timezone) : start;
  if (end < start) return [start];
  const all = datesBetween(start, end).slice(0, MAX_SPLIT_DAYS);
  const days = all.filter((d) => isWorkingDay(calendar, d) && !excused.has(d));
  return days.length > 0 ? days : [end];
}

/**
 * Minutes of the estimate that belong to `date` (D-145): estimate ÷ working days, the remainder on the last day.
 * null = unknown (no estimate, or the date is outside the planned days — e.g. the task is overdue). Never 0 for
 * "unknown" (spec: missing estimates are Unknown, never zero).
 */
export function splitMinutes(task, date, workDays) {
  if (!task.estimatedMinutes) return null;
  const index = workDays.indexOf(date);
  if (index === -1) return null;
  const each = Math.floor(task.estimatedMinutes / workDays.length);
  const rest = task.estimatedMinutes - each * workDays.length;
  return index === workDays.length - 1 ? each + rest : each;
}

const STATUS_NOTE = {
  TODO: 'Not started yet',
  IN_PROGRESS: 'In progress',
  IN_REVIEW: 'In review',
  BLOCKED: 'Blocked',
  COMPLETED: 'Completed',
};

/**
 * The AUTO entries and the Blockers text for one employee and date (D-143 … D-146).
 * `skipTaskIds` = tasks already in the report, which are not added again.
 */
export function buildAutoEntries({ tasks, date, calendar, excused, skipTaskIds = new Set(), room = MAX_ENTRIES }) {
  const entries = [];
  const blockers = [];
  for (const task of pickTasks(tasks, date, calendar.timezone)) {
    if (skipTaskIds.has(Number(task.id))) continue;
    const workDays = taskWorkDays(task, calendar, excused);
    const due = task.dueAt ? localDate(new Date(task.dueAt), calendar.timezone) : null;
    const overdue = due !== null && due < date && task.status !== 'COMPLETED';
    const notes = [STATUS_NOTE[task.status] ?? task.status];
    if (overdue) notes.push(`overdue since ${due}`);
    if (task.status === 'TODO') notes.push('planned');
    entries.push({
      workType: 'TASK',
      taskId: Number(task.id),
      description: task.title,
      minutesSpent: task.status === 'TODO' || overdue ? null : splitMinutes(task, date, workDays),
      progressNote: notes.join(' — '),
    });
    if (task.status === 'BLOCKED') {
      blockers.push(task.blockedReason ? `${task.title}: ${task.blockedReason}` : task.title);
    }
  }
  return { entries: entries.slice(0, Math.max(0, room)), blockers };
}

/** More than 24 hours in total: every known time is scaled down to fit, with a note (D-146). */
export function capDay(entries, alreadyMinutes = 0) {
  const total = entries.reduce((sum, e) => sum + (e.minutesSpent ?? 0), 0);
  const room = MAX_DAY_MINUTES - alreadyMinutes;
  if (total <= room) return entries;
  const factor = Math.max(0, room) / total;
  return entries.map((e) =>
    e.minutesSpent == null
      ? e
      : {
          ...e,
          minutesSpent: Math.floor(e.minutesSpent * factor),
          progressNote: `${e.progressNote} — time shortened to fit the day`,
        },
  );
}
