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

// ---------- Stage 5B ----------

export const TASK_STATUS_FILTERS = [
  { value: '', label: 'All statuses' },
  { value: 'open', label: 'Open tasks' },
  { value: 'closed', label: 'Completed or cancelled' },
  { value: 'TODO', label: 'To do' },
  { value: 'IN_PROGRESS', label: 'In progress' },
  { value: 'BLOCKED', label: 'Blocked' },
  { value: 'IN_REVIEW', label: 'In review' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'CANCELLED', label: 'Cancelled' },
];

export const DUE_FILTERS = [
  { value: '', label: 'Any due date' },
  { value: 'overdue', label: 'Overdue' },
  { value: 'next7', label: 'Due in the next 7 days' },
  { value: 'none', label: 'No due date' },
];

export const WHEN_FILTERS = [
  { value: 'period', label: 'Tasks active in the period' },
  { value: 'any', label: 'All tasks, any time' },
];

export const ARCHIVED_FILTERS = [
  { value: 'active', label: 'Active projects' },
  { value: 'archived', label: 'Archived projects' },
  { value: 'all', label: 'All projects' },
];

/** A length of time from minutes: "45 min", "5 h 10 min", "3 d 4 h"; "—" when there is none. */
export function formatDuration(minutes) {
  if (minutes === null || minutes === undefined) return '—';
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 1440) {
    const rest = minutes % 60;
    return rest ? `${Math.floor(minutes / 60)} h ${rest} min` : `${minutes / 60} h`;
  }
  const hours = Math.floor((minutes % 1440) / 60);
  return hours ? `${Math.floor(minutes / 1440)} d ${hours} h` : `${Math.floor(minutes / 1440)} d`;
}

/** The report's name as its tab shows it, from its address. */
export function reportTitle(path) {
  if (path.startsWith('/daily-compliance/days')) return 'Daily submission register — days';
  if (path.startsWith('/daily-compliance')) return 'Daily submission register';
  if (/^\/employees\/\d+\/tasks/.test(path)) return 'Employee tasks';
  if (/^\/employees\/\d+\/blockers/.test(path)) return 'Employee blockers';
  if (path.startsWith('/employees')) return 'Employee work summary';
  if (path.startsWith('/tasks')) return 'Task performance';
  if (path.startsWith('/projects')) return 'Project progress';
  if (path.startsWith('/team-capacity')) return 'Team capacity';
  if (path.startsWith('/activity')) return 'Activity';
  return 'Report';
}
