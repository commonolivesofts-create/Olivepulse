/** Project status (D-23) and priority (D-24) labels and badge tones. Tasks (3B) reuse the priority scale. */
export const PROJECT_STATUSES = [
  { value: 'PLANNED', label: 'Planned', tone: 'neutral' },
  { value: 'ACTIVE', label: 'Active', tone: 'success' },
  { value: 'ON_HOLD', label: 'On hold', tone: 'warning' },
  { value: 'COMPLETED', label: 'Completed', tone: 'primary' },
  { value: 'CANCELLED', label: 'Cancelled', tone: 'neutral' },
];

export const PRIORITIES = [
  { value: 'LOW', label: 'Low', tone: 'neutral' },
  { value: 'MEDIUM', label: 'Medium', tone: 'info' },
  { value: 'HIGH', label: 'High', tone: 'warning' },
  { value: 'CRITICAL', label: 'Critical', tone: 'danger' },
];

export const MEMBER_ROLES = [
  { value: 'LEAD', label: 'Lead' },
  { value: 'MEMBER', label: 'Member' },
];

const find = (list, value) => list.find((item) => item.value === value) ?? { label: value, tone: 'neutral' };
export const projectStatus = (value) => find(PROJECT_STATUSES, value);
export const priority = (value) => find(PRIORITIES, value);
export const memberRoleLabel = (value) => find(MEMBER_ROLES, value).label;
