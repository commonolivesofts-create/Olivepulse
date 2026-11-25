export const ENTITY_TYPES = [
  { value: 'SCHOOL', label: 'School' },
  { value: 'COMPANY', label: 'Company' },
  { value: 'OTHER', label: 'Other' },
];
export const ENTITY_STATUSES = [
  { value: 'ACTIVE', label: 'Active' },
  { value: 'INACTIVE', label: 'Inactive' },
];

export const entityTypeLabel = (value) => ENTITY_TYPES.find((t) => t.value === value)?.label ?? value;

/** Today as 'YYYY-MM-DD' in the browser's time zone (a default for date fields only; the server decides). */
export const localToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const WEEKDAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const WEEKDAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const HOLIDAY_TYPES = [
  { value: 'PUBLIC', label: 'Public' },
  { value: 'OPTIONAL', label: 'Optional' },
  { value: 'COMPULSORY', label: 'Compulsory' },
];
export const holidayTypeLabel = (value) => HOLIDAY_TYPES.find((t) => t.value === value)?.label ?? value;

export const ASSIGNMENT_TYPES = [
  { value: 'REGULAR', label: 'Regular' },
  { value: 'TEMPORARY', label: 'Temporary' },
];

/** How each kind of day looks in the calendars: a label and a Badge tone (colours come from the tokens). */
export const DAY_TYPES = {
  WORKDAY: { label: 'Workday', tone: 'primary', short: '' },
  WEEK_OFF: { label: 'Weekly off', tone: 'neutral', short: 'Off' },
  HOLIDAY: { label: 'Holiday', tone: 'success', short: 'Hol' },
  NO_SHIFT: { label: 'No shift', tone: 'warning', short: '—' },
  NOT_ASSIGNED: { label: 'Not in this entity', tone: 'neutral', short: '' },
};

/** Minutes as "8 h 30 min". */
export const formatMinutes = (minutes) => {
  if (minutes == null) return '—';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h ? `${h} h` : null, m ? `${m} min` : null].filter(Boolean).join(' ') || '0 min';
};

/** This month as 'YYYY-MM' (browser time; a default for the month picker only). */
export const thisMonth = () => localToday().slice(0, 7);

export const POLICY_METHODS = [
  { value: 'FIRST_LAST', label: 'First IN / last OUT' },
  { value: 'PAIRS', label: 'IN/OUT pairs' },
];
export const BREAK_METHODS = [
  { value: 'FIXED', label: 'Fixed break of the shift' },
  { value: 'ACTUAL', label: 'Actual breaks between pairs' },
];
export const methodLabel = (value) => POLICY_METHODS.find((m) => m.value === value)?.label ?? value;

/** Attendance results as Badge tones (colours come from the tokens). */
export const ATTENDANCE_STATUS = {
  PRESENT: { label: 'Present', tone: 'success' },
  HALF_DAY: { label: 'Half day', tone: 'warning' },
  ABSENT: { label: 'Absent', tone: 'danger' },
  LEAVE: { label: 'On leave', tone: 'info' },
  HOLIDAY: { label: 'Holiday', tone: 'info' },
  WEEK_OFF: { label: 'Weekly off', tone: 'neutral' },
  MISSING_PUNCH: { label: 'Missing punch', tone: 'warning' },
  PENDING: { label: 'Pending review', tone: 'warning' },
};
