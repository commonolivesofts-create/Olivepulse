const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const dateOnly = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

/** "15 Oct 2026, 18:42" in the viewer's locale and time zone; "—" for empty values. */
export function formatDateTime(value) {
  return value ? dateTime.format(new Date(value)) : '—';
}

/** "15 Oct 2026" for a DATE value such as "2026-10-15" (not shifted by time zone). */
export function formatDate(value) {
  if (!value) return '—';
  const [year, month, day] = String(value).slice(0, 10).split('-').map(Number);
  return dateOnly.format(new Date(year, month - 1, day));
}
