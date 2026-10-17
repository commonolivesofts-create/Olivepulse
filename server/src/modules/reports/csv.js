import { AppError } from '../../utils/AppError.js';

/** At most this many rows in one download (D-79); otherwise the filters must be narrowed. */
export const MAX_EXPORT_ROWS = 100000;

/**
 * One CSV cell. Text that a spreadsheet would run as a formula (starting with = + - @, or a tab / carriage
 * return) gets a leading apostrophe, so a name like "=HYPERLINK(…)" stays plain text (CSV injection).
 */
export function csvCell(value) {
  if (value === null || value === undefined) return '';
  let text = String(value);
  // Only text is protected: numbers (counts, rates) stay numbers.
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/**
 * The whole file: a UTF-8 BOM (so Excel shows names with accents correctly), a header row and the rows.
 * @param {{ header: string, value: (row: object) => unknown }[]} columns
 */
export function toCsv(columns, rows) {
  if (rows.length > MAX_EXPORT_ROWS) {
    throw new AppError(
      400,
      'EXPORT_TOO_LARGE',
      `This download would have ${rows.length} rows; the most is ${MAX_EXPORT_ROWS}. Choose a shorter period or fewer people.`,
    );
  }
  const lines = [columns.map((c) => csvCell(c.header)).join(',')];
  for (const row of rows) lines.push(columns.map((c) => csvCell(c.value(row))).join(','));
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

const formatters = new Map();
/** "2026-10-17 14:30" in the company time zone: readable, and sorts correctly in a spreadsheet. */
export function csvDateTime(instant, timeZone) {
  if (!instant) return '';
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
        hourCycle: 'h23',
      }),
    );
  }
  const parts = Object.fromEntries(
    formatters
      .get(timeZone)
      .formatToParts(new Date(instant))
      .map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
}

/** Sends a CSV download. The file is made for this request only and never stored on the server. */
export function sendCsv(res, filename, csv) {
  res.set({
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="${filename.replace(/[^A-Za-z0-9._-]/g, '_')}"`,
    'Cache-Control': 'no-store',
  });
  res.send(csv);
}
