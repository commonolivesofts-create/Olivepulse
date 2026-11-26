import { formatDate } from '../../utils/format.js';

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
export const REQUEST_STATUS = {
  PENDING: { label: 'Pending', tone: 'warning' },
  APPROVED: { label: 'Approved', tone: 'success' },
  REJECTED: { label: 'Rejected', tone: 'danger' },
  CANCELLED: { label: 'Cancelled', tone: 'neutral' },
};
export const ACTION_LABELS = {
  SUBMITTED: 'Submitted',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled',
  APPLIED: 'Applied',
  APPLY_FAILED: 'Could not be applied',
};

/** A short description of the details of a request. */
export function describeDetails(kind, d = {}, shiftName) {
  if (kind === 'REGULARIZATION') {
    const parts = [d.inTime && `IN ${d.inTime}`, d.outTime && `OUT ${d.outTime}${d.outNextDay ? ' (next day)' : ''}`];
    return parts.filter(Boolean).join(' · ');
  }
  if (kind === 'SHIFT_CHANGE') return shiftName ? `To ${shiftName}` : 'Shift change';
  if (kind === 'OVERTIME') return `${d.minutes} minutes`;
  if (kind === 'COMP_OFF') return d.days === 0.5 ? 'Half day worked' : 'Full day worked';
  if (kind === 'LEAVE') return d.units != null ? `${d.units} day(s)` : '';
  return '';
}

/** Where a request in a combined list opens. */
export const requestLink = (r) => (r.source === 'LEAVE' ? `/hrms/leave/requests/${r.id}` : `/hrms/requests/${r.id}`);

/** The dates of a request as text. */
export const period = (r) =>
  r.fromDate === r.toDate ? formatDate(r.fromDate) : `${formatDate(r.fromDate)} – ${formatDate(r.toDate)}`;
