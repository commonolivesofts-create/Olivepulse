import { AppError } from '../../utils/AppError.js';
import { addDays, daysBetween, weekdayIso, zonedToUtc } from '../../utils/workTime.js';
import { todayIn } from '../dailyReports/workdays.js';

/** Date presets (RPT-001, D-76). Weeks run Monday to Sunday; "this …" periods end today. */
export const PRESETS = ['today', 'this_week', 'this_month', 'last_month', 'custom'];
export const MAX_PERIOD_DAYS = 366;

const fieldError = (field, message) =>
  new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', [{ field, message }]);

/**
 * The work dates and instants of a report period, in the company time zone.
 * Returns { preset, from, to, today, startAt, endAt, asOf }: `from`/`to` are work dates (to is never after
 * today), `startAt`/`endAt` the instants of the first and the day after the last date, and `asOf` the moment
 * "open / overdue" is judged at (the end of the period, or now for a period that ends today).
 */
export function resolvePeriod(calendar, { period = 'this_month', from, to } = {}, now = new Date()) {
  const today = todayIn(calendar, now);
  let first;
  let last = today;
  switch (period) {
    case 'today':
      first = today;
      break;
    case 'this_week':
      first = addDays(today, 1 - weekdayIso(today));
      break;
    case 'this_month':
      first = `${today.slice(0, 7)}-01`;
      break;
    case 'last_month': {
      const firstOfThisMonth = `${today.slice(0, 7)}-01`;
      last = addDays(firstOfThisMonth, -1);
      first = `${last.slice(0, 7)}-01`;
      break;
    }
    case 'custom':
      if (!from) throw fieldError('from', 'Choose the first day.');
      if (!to) throw fieldError('to', 'Choose the last day.');
      first = from;
      last = to > today ? today : to;
      if (first > last) throw fieldError('from', 'The first day cannot be after the last day (or after today).');
      if (daysBetween(first, last) >= MAX_PERIOD_DAYS) {
        throw fieldError('from', `Choose at most ${MAX_PERIOD_DAYS} days.`);
      }
      break;
    default:
      throw fieldError('period', 'Choose a period.');
  }
  const startAt = zonedToUtc(first, '00:00', calendar.timezone);
  const endAt = zonedToUtc(addDays(last, 1), '00:00', calendar.timezone);
  const asOf = endAt < now ? endAt : now;
  return { preset: period, from: first, to: last, today, startAt, endAt, asOf };
}
