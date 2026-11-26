/** Stage 12 labels. */
export const KIND_LABELS = {
  REGULARIZATION: 'Attendance regularization',
  SHIFT_CHANGE: 'Shift change',
  OVERTIME: 'Overtime',
  COMP_OFF: 'Compensatory off',
  GENERAL: 'General request',
};
export const APPROVER_LABELS = {
  REPORTING_MANAGER: 'Reporting manager',
  ROLE: 'Anyone with a role',
  EMPLOYEE: 'A named person',
};
export const DELEGATION_STATES = {
  ACTIVE: { label: 'Active', tone: 'success' },
  UPCOMING: { label: 'Upcoming', tone: 'info' },
  ENDED: { label: 'Ended', tone: 'neutral' },
  REVOKED: { label: 'Revoked', tone: 'neutral' },
};
