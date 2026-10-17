import { Op } from 'sequelize';
import { DailyComplianceDay, DailyReport, DailyReportException } from '../../database/models/index.js';
import { datesBetween } from '../../utils/workTime.js';
import { effectiveRequirement } from '../employees/reportingPolicy.js';
import { dayState, reportingStart, todayIn } from './workdays.js';

/**
 * The single place that decides which days are expected and missing (spec 5.3, decision D-47, risk R-09).
 * My history (4A), the team monitor and a person's days (4B) — and the reminders in 4C — all use it.
 * Finished days are saved in daily_compliance_days (4E, risk R-21): for those, the saved rules of that day are
 * used instead of today's calendar and settings (see freeze.service.js).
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

/** The saved rules of a finished day, in the form dayState() takes. */
export const frozenRules = (row) =>
  row
    ? {
        kind: row.dayKind,
        required: Boolean(row.wasRequired),
        active: Boolean(row.wasActive),
        started: Boolean(row.hadStarted),
      }
    : null;

/** The holiday name to show: only when the day (as saved, for finished days) really is a holiday or special day. */
function holidayName(ctx, date, kind, frozen) {
  const holiday = ctx.calendar.holidays.get(date);
  if (!frozen) return holiday?.name ?? null;
  if (kind === 'HOLIDAY') return holiday && !holiday.isWorkingOverride ? holiday.name : null;
  return holiday?.isWorkingOverride && kind === 'WORKING' ? holiday.name : null;
}

/**
 * One date for one employee. `forOthers` hides drafts: a draft is still being written, so a manager sees
 * the day as due or missing (D-54). `frozen` is the day's saved row, when the day is finished (D-70).
 */
export function dayInfo(ctx, date, report, exception, { now = new Date(), forOthers = false, frozen = null } = {}) {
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
    frozen: frozenRules(frozen),
    now,
  });
  return {
    date,
    state,
    expected,
    kind,
    saved: Boolean(frozen),
    holidayName: holidayName(ctx, date, kind, frozen),
    excuse: exception ? { reasonCode: exception.reasonCode, note: exception.note } : null,
    report: shown
      ? { id: Number(shown.id), status: shown.status, submittedAt: shown.submittedAt, isLate: Boolean(shown.isLate) }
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
 * Reports, excused days and saved days of several employees between two dates, grouped as
 * Map<employeeId, { reports: Map<date, report>, exceptions: Map<date, exception>, frozen: Map<date, row> }>.
 */
export async function loadDayRecords(employeeIds, first, last) {
  const where = { employeeId: employeeIds.length ? employeeIds : [0], workDate: { [Op.between]: [first, last] } };
  // Plain rows (raw): a report over 500 people reads tens of thousands of rows, and building full model
  // objects for them took most of the time (5D-3 speed test). Booleans come back as 0/1, hence Boolean(…).
  const [reports, exceptions, frozen] = await Promise.all([
    DailyReport.findAll({
      where,
      attributes: ['id', 'employeeId', 'workDate', 'status', 'submittedAt', 'isLate'],
      raw: true,
    }),
    DailyReportException.findAll({ where, attributes: ['employeeId', 'workDate', 'reasonCode', 'note'], raw: true }),
    DailyComplianceDay.findAll({
      where,
      attributes: ['employeeId', 'workDate', 'dayKind', 'wasRequired', 'wasActive', 'hadStarted', 'source'],
      raw: true,
    }),
  ]);
  const byEmployee = new Map(
    employeeIds.map((id) => [Number(id), { reports: new Map(), exceptions: new Map(), frozen: new Map() }]),
  );
  for (const report of reports) byEmployee.get(Number(report.employeeId))?.reports.set(report.workDate, report);
  for (const exception of exceptions) {
    byEmployee.get(Number(exception.employeeId))?.exceptions.set(exception.workDate, exception);
  }
  for (const row of frozen) byEmployee.get(Number(row.employeeId))?.frozen.set(row.workDate, row);
  return byEmployee;
}

/** Every date from `first` to `last` for one employee, newest first. */
export function daysOf(ctx, records, first, last, options) {
  return datesBetween(first, last)
    .reverse()
    .map((date) =>
      dayInfo(ctx, date, records.reports.get(date), records.exceptions.get(date), {
        ...options,
        frozen: records.frozen.get(date),
      }),
    );
}
