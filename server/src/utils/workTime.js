/**
 * Local dates and times in the company time zone, using only the built-in Intl time-zone data.
 * Work dates are 'YYYY-MM-DD' strings (the company's local calendar day); instants are JavaScript Dates (UTC).
 * Done in Node rather than SQL because MariaDB's CONVERT_TZ needs time-zone tables XAMPP does not load.
 */

const formatters = new Map();
function formatterFor(timeZone) {
  if (!formatters.has(timeZone)) {
    formatters.set(
      timeZone,
      new Intl.DateTimeFormat('en-CA', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hourCycle: 'h23',
      }),
    );
  }
  return formatters.get(timeZone);
}

/** True for names such as "Asia/Karachi" or "UTC" that this Node version knows. */
export function isValidTimeZone(timeZone) {
  if (typeof timeZone !== 'string' || timeZone.length === 0 || timeZone.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

/** The wall-clock parts of an instant in a time zone. */
function zonedParts(instant, timeZone) {
  const parts = Object.fromEntries(
    formatterFor(timeZone)
      .formatToParts(instant)
      .filter((part) => part.type !== 'literal')
      .map((part) => [part.type, Number(part.value)]),
  );
  return parts;
}

const pad = (n) => String(n).padStart(2, '0');

/** 'YYYY-MM-DD' of an instant in the time zone. */
export function localDate(instant, timeZone) {
  const p = zonedParts(instant, timeZone);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

/** 'HH:MM' (24-hour) of an instant in the time zone. */
export function localTime(instant, timeZone) {
  const p = zonedParts(instant, timeZone);
  return `${pad(p.hour % 24)}:${pad(p.minute)}`;
}

/** How far the time zone is ahead of UTC at that instant, in milliseconds. */
function offsetAt(instantMs, timeZone) {
  const p = zonedParts(new Date(instantMs), timeZone);
  const wallAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return wallAsUtc - Math.floor(instantMs / 1000) * 1000;
}

/**
 * The instant at which the wall clock in the time zone shows `date` `time` ('HH:MM').
 * Daylight-saving changes are handled by re-checking the offset at the result.
 */
export function zonedToUtc(date, time, timeZone) {
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  const wallAsUtc = Date.UTC(year, month - 1, day, hour, minute);
  const first = wallAsUtc - offsetAt(wallAsUtc, timeZone);
  const second = wallAsUtc - offsetAt(first, timeZone);
  return new Date(second);
}

/** 'YYYY-MM-DD' plus n days (n may be negative). */
export function addDays(date, n) {
  const [year, month, day] = date.split('-').map(Number);
  const d = new Date(Date.UTC(year, month - 1, day + n));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** ISO weekday of a date: 1 = Monday … 7 = Sunday. */
export function weekdayIso(date) {
  const [year, month, day] = date.split('-').map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return weekday === 0 ? 7 : weekday;
}

/** True for a real calendar date written as 'YYYY-MM-DD'. */
export function isValidDate(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  return addDays(date, 0) === date;
}

/** Every date from `from` to `to`, both included. */
export function datesBetween(from, to) {
  const dates = [];
  for (let d = from; d <= to; d = addDays(d, 1)) dates.push(d);
  return dates;
}

/** Number of days from `from` to `to` (positive when `to` is later). */
export function daysBetween(from, to) {
  const ms = (date) => Date.UTC(...date.split('-').map((v, i) => Number(v) - (i === 1 ? 1 : 0)));
  return Math.round((ms(to) - ms(from)) / 86400000);
}

const readable = new Map();
/** "17 Oct 2026, 14:30" in the time zone — for notification texts, which are written on the server. */
export function formatInstant(instant, timeZone) {
  if (!readable.has(timeZone)) {
    readable.set(
      timeZone,
      new Intl.DateTimeFormat('en-GB', { timeZone, dateStyle: 'medium', timeStyle: 'short', hourCycle: 'h23' }),
    );
  }
  return readable.get(timeZone).format(instant);
}

/** "17 Oct 2026" for a work date. */
export function formatWorkDate(date) {
  const [year, month, day] = date.split('-').map(Number);
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', dateStyle: 'medium' }).format(
    new Date(Date.UTC(year, month - 1, day)),
  );
}
