/** Labels for daily updates (decisions D-47 … D-51). */

/** The state of one day, as computed by the server (D-47). */
export const DAY_STATES = {
  SUBMITTED: { label: 'Submitted', tone: 'success' },
  SUBMITTED_LATE: { label: 'Submitted late', tone: 'warning' },
  DUE: { label: 'Due today', tone: 'info' },
  MISSING: { label: 'Missing', tone: 'danger' },
  EXCUSED: { label: 'Excused', tone: 'primary' },
  NON_WORKING: { label: 'Day off', tone: 'neutral' },
  NOT_REQUIRED: { label: 'Optional', tone: 'neutral' },
  BEFORE_START: { label: 'Before start', tone: 'neutral' },
  FUTURE: { label: 'Upcoming', tone: 'neutral' },
};
export const dayStateLabel = (state) => DAY_STATES[state] ?? { label: state, tone: 'neutral' };

export const WORK_TYPES = [
  { value: 'TASK', label: 'Task' },
  { value: 'PROJECT', label: 'Project work' },
  { value: 'MEETING', label: 'Meeting' },
  { value: 'SUPPORT', label: 'Support' },
  { value: 'ADMIN', label: 'Admin work' },
  { value: 'LEARNING', label: 'Learning' },
  { value: 'OTHER', label: 'Other' },
];
export const workTypeLabel = (value) => WORK_TYPES.find((t) => t.value === value)?.label ?? value;

export const EXCUSE_REASONS = [
  { value: 'LEAVE', label: 'Leave' },
  { value: 'SICK', label: 'Sick' },
  { value: 'BUSINESS_TRIP', label: 'Business trip' },
  { value: 'TRAINING', label: 'Training' },
  { value: 'OTHER', label: 'Other' },
];
export const excuseLabel = (value) => EXCUSE_REASONS.find((r) => r.value === value)?.label ?? value;

export const WEEKDAYS = [
  { value: 1, label: 'Monday' },
  { value: 2, label: 'Tuesday' },
  { value: 3, label: 'Wednesday' },
  { value: 4, label: 'Thursday' },
  { value: 5, label: 'Friday' },
  { value: 6, label: 'Saturday' },
  { value: 7, label: 'Sunday' },
];

const longDate = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

/** An end-of-day instant (next midnight) as the day it ends: "Mon, 19 Oct 2026". */
export const endOfDayLabel = (instant) => longDate.format(new Date(new Date(instant).getTime() - 1));

/** "Weekend" or the holiday's name, for days off. */
export function dayOffLabel(day) {
  if (day.kind === 'HOLIDAY') return day.holidayName ?? 'Holiday';
  if (day.kind === 'WEEKEND') return 'Weekend';
  return null;
}
