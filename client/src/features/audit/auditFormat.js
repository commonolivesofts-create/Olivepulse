import { formatDateTime } from '../../utils/format.js';

/** Readable names for audit actions. Unknown actions fall back to "Some action". */
const ACTION_LABELS = {
  ADMIN_BOOTSTRAPPED: 'First Admin created',
  ACCOUNT_ACTIVATED: 'Account activated',
  LOGIN_SUCCEEDED: 'Signed in',
  LOGIN_FAILED: 'Sign-in failed',
  LOGOUT: 'Signed out',
  LOGOUT_ALL: 'Signed out everywhere',
  SESSIONS_REVOKED_OTHERS: 'Signed out other devices',
  SESSION_REVOKED: 'Signed out a device',
  SESSION_REVOKED_BY_ADMIN: 'Device signed out by Admin',
  SESSIONS_REVOKED_BY_ADMIN: 'Signed out everywhere by Admin',
  PASSWORD_CHANGED: 'Password changed',
  PASSWORD_RESET_REQUESTED: 'Password reset requested',
  PASSWORD_RESET_COMPLETED: 'Password reset',
  PROFILE_UPDATED: 'Profile updated',
  REAUTH_SUCCEEDED: 'Password confirmed',
  REAUTH_FAILED: 'Password confirmation failed',
  EMPLOYEE_CREATED: 'Employee created',
  EMPLOYEE_UPDATED: 'Employee updated',
  EMPLOYEE_DEACTIVATED: 'Employee deactivated',
  EMPLOYEE_REACTIVATED: 'Employee reactivated',
  MANAGER_CHANGED: 'Manager changed',
  REPORT_POLICY_CHANGED: 'Daily report requirement changed',
  INVITATION_SENT: 'Invitation sent',
  INVITATION_RESENT: 'Invitation resent',
  INVITATION_FAILED: 'Invitation could not be sent',
  ROLE_CHANGED: 'Role changed',
  ROLE_PERMISSIONS_CHANGED: 'Role permissions changed',
  PROJECT_CREATED: 'Project created',
  ENTITY_CREATED: 'Entity created',
  ENTITY_UPDATED: 'Entity changed',
  MODULE_ACCESS_CHANGED: 'Module access changed',
  ENTITY_ASSIGNMENT_ADDED: 'Assigned to entity',
  ENTITY_ASSIGNMENT_ENDED: 'Entity assignment ended',
  SHIFT_CREATED: 'Shift created',
  SHIFT_UPDATED: 'Shift changed',
  DEFAULT_SHIFT_CHANGED: 'Default shift changed',
  SHIFT_ASSIGNED: 'Shift assigned',
  SHIFT_ASSIGNMENT_ENDED: 'Shift assignment ended',
  SHIFT_ASSIGNMENT_CANCELLED: 'Shift assignment cancelled',
  ATTENDANCE_POLICY_CREATED: 'Attendance policy created',
  ATTENDANCE_POLICY_UPDATED: 'Attendance policy changed',
  ATTENDANCE_ENTERED: 'Attendance entered',
  ATTENDANCE_CORRECTED: 'Attendance corrected',
  ATTENDANCE_RECALCULATED: 'Attendance recalculated',
  ATTENDANCE_IMPORT_UPLOADED: 'Attendance file uploaded',
  ATTENDANCE_IMPORT_SUBMITTED: 'Attendance file submitted',
  ATTENDANCE_IMPORT_APPROVED: 'Attendance file approved',
  ATTENDANCE_IMPORT_REJECTED: 'Attendance file rejected',
  ATTENDANCE_MONTH_APPROVED: 'Attendance month approved',
  ATTENDANCE_MONTH_LOCKED: 'Attendance month locked',
  ATTENDANCE_MONTH_REOPENED: 'Attendance month reopened',
  SETTING_CHANGED: 'Setting changed',
  LEAVE_TYPE_CREATED: 'Leave type created',
  LEAVE_TYPE_UPDATED: 'Leave type changed',
  LEAVE_POLICY_CREATED: 'Leave policy created',
  LEAVE_POLICY_UPDATED: 'Leave policy changed',
  LEAVE_OPENING_SET: 'Leave opening balance set',
  LEAVE_BALANCE_ADJUSTED: 'Leave balance adjusted',
  LEAVE_CREDITS_POSTED: 'Leave credits posted',
  LEAVE_YEAR_END_POSTED: 'Leave year closed',
  LEAVE_APPLIED: 'Leave applied',
  LEAVE_APPROVED: 'Leave approved',
  LEAVE_REJECTED: 'Leave rejected',
  LEAVE_CANCELLED: 'Leave cancelled',
  LEAVE_FILE_ADDED: 'File added to leave',
  LEAVE_FILE_REMOVED: 'File removed from leave',
  COLLECTOR_CREATED: 'Collector created',
  COLLECTOR_UPDATED: 'Collector changed',
  COLLECTOR_KEY_ROTATED: 'Collector key replaced',
  COLLECTOR_REVOKED: 'Collector key revoked',
  DEVICE_CREATED: 'Biometric device added',
  DEVICE_UPDATED: 'Biometric device changed',
  DEVICE_GO_LIVE_CHANGED: 'Device go-live changed',
  BIOMETRIC_ID_MAPPED: 'Device ID mapped',
  BIOMETRIC_ID_ENDED: 'Device ID mapping ended',
  RECOVERY_REQUESTED: 'Device re-read requested',
  SALARY_COMPONENT_CREATED: 'Salary component created',
  SALARY_COMPONENT_UPDATED: 'Salary component changed',
  SALARY_STRUCTURE_CREATED: 'Salary structure created',
  SALARY_STRUCTURE_UPDATED: 'Salary structure changed',
  SALARY_PROPOSED: 'Salary change proposed',
  SALARY_APPROVED: 'Salary change approved',
  SALARY_REJECTED: 'Salary change rejected',
  SALARY_HELD: 'Salary put on hold',
  SALARY_RELEASED: 'Salary released',
  PAYROLL_PROFILE_UPDATED: 'Payroll profile changed',
  PAYROLL_SETTING_CREATED: 'Payroll setting created',
  PAYROLL_SETTING_UPDATED: 'Payroll setting changed',
  STATUTORY_RULE_CREATED: 'Statutory rule created',
  STATUTORY_RULE_UPDATED: 'Statutory rule changed',
  PENALTY_RULE_CREATED: 'Penalty rule created',
  PENALTY_RULE_UPDATED: 'Penalty rule changed',
  ADJUSTMENT_TYPE_CREATED: 'Adjustment type created',
  ADJUSTMENT_TYPE_UPDATED: 'Adjustment type changed',
  PAYROLL_MONTH_CREATED: 'Payroll month created',
  PAYROLL_CALCULATED: 'Payroll calculated',
  PENALTY_PROPOSED: 'Penalty proposed',
  PENALTY_APPROVED: 'Penalty approved',
  PENALTY_REJECTED: 'Penalty rejected',
  PENALTY_AMENDMENT_PROPOSED: 'Penalty amendment proposed',
  PENALTY_REVERSED: 'Penalty reversed',
  PENALTY_FILE_ADDED: 'Penalty file added',
  ADJUSTMENT_ENTERED: 'Payroll adjustment entered',
  ADJUSTMENT_APPROVED: 'Payroll adjustment approved',
  ADJUSTMENT_REJECTED: 'Payroll adjustment rejected',
  ADJUSTMENT_CANCELLED: 'Payroll adjustment cancelled',
  ADJUSTMENTS_IMPORTED: 'Payroll adjustments imported',
  LOAN_CREATED: 'Loan created',
  LOAN_APPROVED: 'Loan approved',
  LOAN_REJECTED: 'Loan rejected',
  LOAN_CANCELLED: 'Loan cancelled',
  PAYROLL_APPROVED: 'Payroll approved',
  PAYROLL_LOCKED: 'Payroll locked',
  PAYROLL_REOPENED: 'Payroll reopened',
  PAYSLIP_PUBLISHED: 'Payslip published',
  PAYSLIP_WITHDRAWN: 'Payslip withdrawn',
  SALARY_PAYMENT_UPDATED: 'Salary payment recorded',
  ENTITY_LOGO_CHANGED: 'Entity logo changed',
  PAYROLL_QUERY_RAISED: 'Payroll question asked',
  PAYROLL_QUERY_ANSWERED: 'Payroll question answered',
  PAYROLL_QUERY_FILE_ADDED: 'File added to a payroll question',
  BANK_EXPORT_CREATED: 'Bank payment file made',
  BANK_EXPORT_DOWNLOADED: 'Bank payment file downloaded',
  BANK_EXPORT_CANCELLED: 'Bank payment file cancelled',
  SETTLEMENT_CREATED: 'Full and final settlement worked out',
  SETTLEMENT_RECALCULATED: 'Full and final settlement worked out again',
  SETTLEMENT_APPROVED: 'Full and final settlement approved',
  SETTLEMENT_PAID: 'Full and final settlement paid',
  SETTLEMENT_CANCELLED: 'Full and final settlement cancelled',
  ORG_MASTER_CREATED: 'Organisation record created',
  ORG_MASTER_UPDATED: 'Organisation record changed',
  PERSONAL_PROFILE_UPDATED: 'Personal details changed',
  EMPLOYMENT_RECORD_ADDED: 'Employment record added',
  EMPLOYEE_DOCUMENT_UPLOADED: 'Document uploaded',
  EMPLOYEE_DOCUMENT_APPROVED: 'Document approved',
  EMPLOYEE_DOCUMENT_REJECTED: 'Document rejected',
  EMPLOYEE_DOCUMENT_REMOVED: 'Document removed',
  GROUP_PROFILE_UPDATED: 'Group profile changed',
  ENTITY_STATUTORY_UPDATED: 'Statutory details changed',
  FINANCIAL_YEAR_SET: 'Financial year set',
  ORG_IMPORT_APPLIED: 'Spreadsheet imported',
  REQUEST_TYPE_CREATED: 'Request type added',
  REQUEST_TYPE_UPDATED: 'Request type changed',
  APPROVAL_STEPS_SAVED: 'Approval steps saved',
  APPROVAL_DELEGATED: 'Approvals delegated',
  APPROVAL_DELEGATION_REVOKED: 'Delegation revoked',
  HR_REQUEST_SUBMITTED: 'Request sent',
  HR_REQUEST_APPROVED: 'Request approved',
  HR_REQUEST_REJECTED: 'Request rejected',
  HR_REQUEST_CANCELLED: 'Request cancelled',
  HR_REQUEST_FILE_ADDED: 'File added to a request',
  HR_REQUEST_FILE_REMOVED: 'File removed from a request',
  ALERT_ACKNOWLEDGED: 'Alert acknowledged',
  HOLIDAY_UPDATED: 'Holiday changed',
  PROJECT_UPDATED: 'Project updated',
  PROJECT_OWNER_CHANGED: 'Project owner changed',
  PROJECT_ARCHIVED: 'Project archived',
  PROJECT_RESTORED: 'Project restored',
  PROJECT_MEMBER_ADDED: 'Member added',
  PROJECT_MEMBER_ROLE_CHANGED: 'Member role changed',
  PROJECT_MEMBER_REMOVED: 'Member removed',
  TASK_CREATED: 'Task created',
  TASK_UPDATED: 'Task edited',
  TASK_ASSIGNED: 'Task reassigned',
  TASK_STATUS_CHANGED: 'Task status changed',
  TASK_APPROVED: 'Task approved',
  TASK_REJECTED: 'Task rejected',
  TASK_RESUBMITTED: 'Task sent again for approval',
  TASK_SETTINGS_CHANGED: 'Task approval setting changed',
  TASK_COMMENT_ADDED: 'Comment added',
  TASK_COMMENT_EDITED: 'Comment edited',
  TASK_COMMENT_DELETED: 'Comment deleted',
  DAILY_REPORT_SUBMITTED: 'Daily report submitted',
  DAILY_REPORT_EDITED: 'Daily report changed',
  DAILY_REPORT_CORRECTED: 'Daily report corrected by Admin',
  NOTIFICATION_RULE_CHANGED: 'Reminder rule changed',
  EMAIL_SETTINGS_CHANGED: 'Email settings changed',
  EMAIL_TEST_SENT: 'Test email sent',
  EMAIL_TEST_FAILED: 'Test email failed',
  REPORTING_POLICY_CHANGED: 'Reporting policy changed',
  WORK_CALENDAR_CREATED: 'Work calendar set up',
  WORK_CALENDAR_CHANGED: 'Work calendar changed',
  HOLIDAY_ADDED: 'Holiday added',
  HOLIDAY_REMOVED: 'Holiday removed',
  DAYS_EXCUSED: 'Days excused',
  EXCUSED_DAY_REMOVED: 'Excused day removed',
  COMPLIANCE_RECALCULATED: 'Finished days recalculated',
  REPORT_EXPORTED: 'Report downloaded',
  REPORT_EMAILED: 'Report emailed',
  REPORT_SETTINGS_CHANGED: 'Report email settings changed',
  LOGIN_CODE_REQUESTED: 'Password correct, code asked',
  MFA_SETUP_STARTED: 'Two-step sign-in set-up started',
  MFA_ENABLED: 'Two-step sign-in turned on',
  MFA_DISABLED: 'Two-step sign-in turned off',
  MFA_RECOVERY_CODE_USED: 'Recovery code used',
  MFA_RECOVERY_CODES_REPLACED: 'New recovery codes',
  MFA_REMOVED_BY_ADMIN: 'Two-step sign-in removed by an Admin',
  MFA_RESET_ON_SERVER: 'Two-step sign-in removed on the server',
};

const FAILURE_ACTIONS = new Set(['LOGIN_FAILED', 'REAUTH_FAILED', 'INVITATION_FAILED', 'EMAIL_TEST_FAILED']);
const SECURITY_ACTIONS = new Set([
  'ROLE_CHANGED',
  'ROLE_PERMISSIONS_CHANGED',
  'EMPLOYEE_DEACTIVATED',
  'SESSION_REVOKED_BY_ADMIN',
  'SESSIONS_REVOKED_BY_ADMIN',
  'PASSWORD_RESET_COMPLETED',
  'PROJECT_OWNER_CHANGED',
  'PROJECT_ARCHIVED',
  'REPORTING_POLICY_CHANGED',
  'TASK_SETTINGS_CHANGED',
  'REPORT_SETTINGS_CHANGED',
  'WORK_CALENDAR_CHANGED',
  'DAILY_REPORT_CORRECTED',
  'EMAIL_SETTINGS_CHANGED',
  'COMPLIANCE_RECALCULATED',
  'MFA_DISABLED',
  'MFA_RECOVERY_CODE_USED',
  'MFA_REMOVED_BY_ADMIN',
  'MFA_RESET_ON_SERVER',
]);

export function actionLabel(action) {
  return (
    ACTION_LABELS[action] ??
    action
      .toLowerCase()
      .replaceAll('_', ' ')
      .replace(/^./, (c) => c.toUpperCase())
  );
}

/** Badge tone for an action: failures red, security changes amber, everything else neutral. */
export function actionTone(action) {
  if (FAILURE_ACTIONS.has(action)) return 'danger';
  if (SECURITY_ACTIONS.has(action)) return 'warning';
  return 'neutral';
}

/** "managerEmployeeId" → "Manager employee id". */
const fieldLabel = (key) =>
  key
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase());

const ISO_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

const show = (value) => {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'string' && ISO_INSTANT.test(value)) return formatDateTime(value);
  if (Array.isArray(value)) return value.length ? value.join(', ') : '—';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
};

/**
 * The fields an audit entry changed: [{ field, from, to }].
 * Entries that only record new information (e.g. a failed sign-in reason) have from = null.
 */
export function describeChanges(entry) {
  const before = entry.oldValue ?? {};
  const after = entry.newValue ?? {};
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])];
  return keys.map((key) => ({
    field: fieldLabel(key),
    from: key in before ? show(before[key]) : null,
    to: key in after ? show(after[key]) : null,
  }));
}
