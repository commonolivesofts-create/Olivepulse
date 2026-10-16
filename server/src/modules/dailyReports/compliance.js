import { Op } from 'sequelize';
import { DailyReport, DailyReportException } from '../../database/models/index.js';
import { datesBetween } from '../../utils/workTime.js';
import { effectiveRequirement } from '../employees/reportingPolicy.js';
import { dayState, reportingStart, todayIn } from './workdays.js';

/**
 * The single place that decides which days are expected and missing (spec 5.3, decision D-47, risk R-09).
 * My history (4A), the team monitor and a person's days (4B) — and the reminders in 4C — all use it.
 */

/** What the rules need to know about one employee. */
export function employeeContext(calendar, policy, employee) {
  return {
    calendar,
    policy,
    employeeId: Number(employee.id),
    start: reportingStart(calendar, employee),
    required: effectiveRequirement(employee.dailyRequirementOverride, policy.defaultRequired).required,
    active: employee.status === 'ACTIVE',
    today: todayIn(calendar),
  };
}

/**
 * One date for one employee. `forOthers` hides drafts: a draft is still being written, so a manager sees
 * the day as due or missing (D-54).
 */
export function dayInfo(ctx, date, report, exception, { now = new Date(), forOthers = false } = {}) {
  const shown = forOthers && report?.status !== 'SUBMITTED' ? null : report;
  const { state, expected, kind } = dayState({
    calendar: ctx.calendar,
    policy: ctx.policy,
    date,
    start: ctx.start,
    required: ctx.required,
    active: ctx.active,
    report: shown,
    exception,
    now,
  });
  return {
    date,
    state,
    expected,
    kind,
    holidayName: ctx.calendar.holidays.get(date)?.name ?? null,
    excuse: exception ? { reasonCode: exception.reasonCode, note: exception.note } : null,
    report: shown
      ? { id: Number(shown.id), status: shown.status, submittedAt: shown.submittedAt, isLate: shown.isLate }
      : null,
  };
}

/** Counts over a list of days. */
export function summarize(days) {
  const count = (...states) => days.filter((d) => states.includes(d.state)).length;
  return {
    expected: days.filter((d) => d.expected).length,
    submitted: count('SUBMITTED', 'SUBMITTED_LATE'),
    late: count('SUBMITTED_LATE'),
    missing: count('MISSING'),
    due: count('DUE'),
    excused: count('EXCUSED'),
  };
}

/**
 * Reports and excused days of several employees between two dates, grouped as
 * Map<employeeId, { reports: Map<date, report>, exceptions: Map<date, exception> }>.
 */
export async function loadDayRecords(employeeIds, first, last) {
  const where = { employeeId: employeeIds.length ? employeeIds : [0], workDate: { [Op.between]: [first, last] } };
  const [reports, exceptions] = await Promise.all([
    DailyReport.findAll({ where, attributes: ['id', 'employeeId', 'workDate', 'status', 'submittedAt', 'isLate'] }),
    DailyReportException.findAll({ where, attributes: ['employeeId', 'workDate', 'reasonCode', 'note'] }),
  ]);
  const byEmployee = new Map(employeeIds.map((id) => [Number(id), { reports: new Map(), exceptions: new Map() }]));
  for (const report of reports) byEmployee.get(Number(report.employeeId))?.reports.set(report.workDate, report);
  for (const exception of exceptions) {
    byEmployee.get(Number(exception.employeeId))?.exceptions.set(exception.workDate, exception);
  }
  return byEmployee;
}

/** Every date from `first` to `last` for one employee, newest first. */
export function daysOf(ctx, records, first, last, options) {
  return datesBetween(first, last)
    .reverse()
    .map((date) => dayInfo(ctx, date, records.reports.get(date), records.exceptions.get(date), options));
}
