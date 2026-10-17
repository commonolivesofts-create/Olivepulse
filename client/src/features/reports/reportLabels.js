/** Labels and URL helpers for the reports (Stage 5A, D-76 … D-80). */

export const PERIODS = [
  { value: 'today', label: 'Today' },
  { value: 'this_week', label: 'This week' },
  { value: 'this_month', label: 'This month' },
  { value: 'last_month', label: 'Last month' },
  { value: 'custom', label: 'Custom dates' },
];

/** Which days a register number counts — the same groups as the server (DAY_GROUPS). */
export const DAY_GROUPS = [
  { value: 'all', label: 'All days' },
  { value: 'expected', label: 'Expected days' },
  { value: 'submitted', label: 'Submitted' },
  { value: 'on_time', label: 'On time' },
  { value: 'late', label: 'Late' },
  { value: 'missing', label: 'Missing' },
  { value: 'due', label: 'Due today' },
  { value: 'excused', label: 'Excused' },
  { value: 'exempt', label: 'Exempt (optional)' },
];

export const TASK_KINDS = {
  assigned: { title: 'Tasks assigned', description: 'Tasks given to this person during the period.' },
  completed: { title: 'Tasks completed', description: 'Tasks this person moved to Completed during the period.' },
  overdue: {
    title: 'Tasks overdue',
    description: 'Tasks that were open and past their due time at the end of the period (or now).',
  },
};

export const PAGE_SIZES = [
  { value: '25', label: '25 per page' },
  { value: '50', label: '50 per page' },
  { value: '100', label: '100 per page' },
];

/** The filters that describe a report period and its people — kept when following a drill-down link. */
export const SHARED_FILTERS = ['period', 'from', 'to', 'managerId', 'employeeId'];

/** A URL with the shared filters of the current report plus extra ones. */
export function reportLink(path, params, extra = {}) {
  const search = new URLSearchParams();
  for (const key of SHARED_FILTERS) if (params[key]) search.set(key, params[key]);
  for (const [key, value] of Object.entries(extra)) {
    if (value === null || value === undefined || value === '') search.delete(key);
    else search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `${path}?${text}` : path;
}

export const rateLabel = (rate) => (rate === null || rate === undefined ? '—' : `${rate}%`);
