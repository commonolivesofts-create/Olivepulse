import { addDays, localDate, weekdayIso, zonedToUtc } from '../../utils/workTime.js';

/**
 * Pure rules about work dates (decisions D-47, D-49, D-50). No database access, so they are easy to test.
 *
 * calendar = { timezone, activeFrom, workingWeekdays: Set<1..7>, holidays: Map<date, { name, isWorkingOverride }> }
 * policy   = { cutoffTime: 'HH:MM' | null, graceMinutes, editWindowWorkingDays, requireMinutes, defaultRequired }
 */

/** WORKING, WEEKEND or HOLIDAY. A holiday marked "working day" counts as working (e.g. a make-up Saturday). */
export function dayKind(calendar, date) {
  const holiday = calendar.holidays.get(date);
  if (holiday) return holiday.isWorkingOverride ? 'WORKING' : 'HOLIDAY';
  return calendar.workingWeekdays.has(weekdayIso(date)) ? 'WORKING' : 'WEEKEND';
}

export const isWorkingDay = (calendar, date) => dayKind(calendar, date) === 'WORKING';

/** Today in the company time zone. */
export const todayIn = (calendar, now = new Date()) => localDate(now, calendar.timezone);

/**
 * When a report for `date` becomes late / missing: the cutoff time plus grace on that day, or the end of the
 * day (next midnight) when no cutoff is set (D-47, D-49).
 */
export function cutoffFor(policy, calendar, date) {
  if (policy.cutoffTime) {
    const cutoff = zonedToUtc(date, policy.cutoffTime, calendar.timezone);
    return new Date(cutoff.getTime() + (policy.graceMinutes ?? 0) * 60000);
  }
  return zonedToUtc(addDays(date, 1), '00:00', calendar.timezone);
}

/**
 * Until when the employee may still edit a submitted report (D-50): the end of the Nth working day after the
 * work date (N = edit window). N = 0 means the end of the work date itself.
 */
export function editWindowEnd(policy, calendar, date) {
  let day = date;
  let remaining = policy.editWindowWorkingDays ?? 1;
  // A year is a safe upper bound even for a calendar with almost no working days.
  for (let guard = 0; remaining > 0 && guard < 366; guard += 1) {
    day = addDays(day, 1);
    if (isWorkingDay(calendar, day)) remaining -= 1;
  }
  return zonedToUtc(addDays(day, 1), '00:00', calendar.timezone);
}

/** The first date reports can be expected from this employee: calendar start and joining date (D-47). */
export function reportingStart(calendar, employee) {
  const joined = employee.hiredOn ?? localDate(new Date(employee.createdAt), calendar.timezone);
  return joined > calendar.activeFrom ? joined : calendar.activeFrom;
}

/**
 * The state of one date for one employee (D-47, 5.3). Returns { state, expected, kind }.
 * state: SUBMITTED, SUBMITTED_LATE, DUE, MISSING (expected days) · EXCUSED, NON_WORKING, NOT_REQUIRED,
 *        BEFORE_START, FUTURE (not expected).
 * A submitted report always shows as submitted, even on a day that was not expected.
 */
export function dayState({ calendar, policy, date, start, required, active, report, exception, now = new Date() }) {
  const kind = dayKind(calendar, date);
  if (report?.status === 'SUBMITTED') {
    return { state: report.isLate ? 'SUBMITTED_LATE' : 'SUBMITTED', expected: isExpected(), kind };
  }
  const today = todayIn(calendar, now);
  if (date > today) return { state: 'FUTURE', expected: false, kind };
  if (date < start) return { state: 'BEFORE_START', expected: false, kind };
  if (exception) return { state: 'EXCUSED', expected: false, kind };
  if (kind !== 'WORKING') return { state: 'NON_WORKING', expected: false, kind };
  if (!required || !active) return { state: 'NOT_REQUIRED', expected: false, kind };
  return { state: now < cutoffFor(policy, calendar, date) ? 'DUE' : 'MISSING', expected: true, kind };

  function isExpected() {
    return date >= start && !exception && kind === 'WORKING' && required && active;
  }
}
