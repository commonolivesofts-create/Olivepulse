/** Task statuses (TSK-003, D-8) with badge tones. Priority reuses the project scale (D-24). */
export const TASK_STATUSES = [
  { value: 'TODO', label: 'To do', tone: 'neutral' },
  { value: 'IN_PROGRESS', label: 'In progress', tone: 'info' },
  { value: 'BLOCKED', label: 'Blocked', tone: 'danger' },
  { value: 'IN_REVIEW', label: 'In review', tone: 'warning' },
  { value: 'COMPLETED', label: 'Completed', tone: 'success' },
  { value: 'CANCELLED', label: 'Cancelled', tone: 'neutral' },
  // D-119, D-124: a task an Employee created, before and after the decision of the person in "Assigned by".
  { value: 'PENDING_APPROVAL', label: 'Waiting for approval', tone: 'primary' },
  { value: 'REJECTED', label: 'Rejected', tone: 'danger' },
];

/**
 * "Assigned by" options (D-120) → SearchSelect groups: the employee's managers, the project's Leads, or (only when
 * there is nobody else) the Admins.
 */
export function approverGroups(options = []) {
  const option = (p) => ({ value: String(p.id), label: p.displayName, description: p.jobTitle ?? p.employeeCode });
  return [
    { label: 'Your managers', group: 'MANAGER' },
    { label: 'Project Leads', group: 'LEAD' },
    { label: 'Admins', group: 'ADMIN' },
  ]
    .map(({ label, group }) => ({ label, options: options.filter((p) => p.group === group).map(option) }))
    .filter((group) => group.options.length > 0);
}

/**
 * "Assigned by Bilal" once approved, "Approver: Bilal" before (D-123); for a task someone gave themselves ("Self",
 * D-132) their own name; null for tasks someone else gave them (the list shows that person as creator anyway).
 */
export function approvalLine(task) {
  if (task.approver) {
    return task.approvedAt ? `Assigned by ${task.approver.displayName}` : `Approver: ${task.approver.displayName}`;
  }
  const self = task.creator && task.assignee && task.creator.employeeId === task.assignee.id;
  return self ? `Assigned by ${task.creator.displayName}` : null;
}

export const taskStatus = (value) =>
  TASK_STATUSES.find((item) => item.value === value) ?? { value, label: value, tone: 'neutral' };

/** Button text for a status move, which depends on where the task comes from. */
export function moveLabel(from, to) {
  if (to === 'IN_PROGRESS') {
    if (from === 'TODO') return 'Start';
    if (from === 'BLOCKED') return 'Resume';
    if (from === 'COMPLETED') return 'Reopen';
    return 'Back to in progress';
  }
  if (to === 'TODO') return from === 'CANCELLED' ? 'Restore' : 'Back to to-do';
  if (from === 'PENDING_APPROVAL' && to === 'CANCELLED') return 'Withdraw';
  return { BLOCKED: 'Mark blocked', IN_REVIEW: 'Send for review', COMPLETED: 'Complete', CANCELLED: 'Cancel task' }[to];
}

/** 90 → "1 h 30 min"; null → "—". */
export function formatMinutes(minutes) {
  if (minutes === null || minutes === undefined || minutes === '') return '—';
  const value = Number(minutes);
  const hours = Math.floor(value / 60);
  const rest = value % 60;
  if (hours === 0) return `${rest} min`;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

// ---------- Due date and time (decision D-34) ----------

const pad = (n) => String(n).padStart(2, '0');
const END_OF_DAY = '23:59';

/**
 * Date + optional time typed in the browser → ISO instant for the API.
 * No time means the end of that day (23:59) in the viewer's time zone. Empty date → null.
 */
export function toDueAt(date, time) {
  if (!date) return null;
  const [year, month, day] = date.split('-').map(Number);
  const [hours, minutes] = (time || END_OF_DAY).split(':').map(Number);
  return new Date(year, month - 1, day, hours, minutes).toISOString();
}

/** ISO instant → { date: 'YYYY-MM-DD', time: 'HH:MM' | '' } in the viewer's time zone ('' = end of day). */
export function fromDueAt(dueAt) {
  if (!dueAt) return { date: '', time: '' };
  const d = new Date(dueAt);
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: time === END_OF_DAY ? '' : time,
  };
}

const dueDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const dueDateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** "18 Oct 2026" for end-of-day due times, "18 Oct 2026, 14:00" otherwise; "—" when there is none. */
export function formatDue(dueAt) {
  if (!dueAt) return '—';
  const { time } = fromDueAt(dueAt);
  return (time ? dueDateTime : dueDate).format(new Date(dueAt));
}

/** Local 'YYYY-MM-DD' → ISO instant of the start of that day (for "from" filters). */
export const startOfDay = (date) => (date ? new Date(`${date}T00:00:00`).toISOString() : undefined);
/** Local 'YYYY-MM-DD' → ISO instant of the start of the next day (for "to" filters, exclusive). */
export function endOfDayExclusive(date) {
  if (!date) return undefined;
  const d = new Date(`${date}T00:00:00`);
  d.setDate(d.getDate() + 1);
  return d.toISOString();
}
