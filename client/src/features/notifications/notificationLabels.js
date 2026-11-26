/** What each reminder rule means, in words, for the rules screen (spec 5.2, D-58 … D-63). */
export const RULE_TEXT = {
  TASK_ASSIGNED: {
    title: 'New or reassigned task',
    who: 'To the new assignee',
    when: 'Right after a task is given to someone (not when you give a task to yourself).',
  },
  TASK_COMPLETED: {
    title: 'Task completed',
    who: 'To the creator and the assignee',
    when: 'When a task is marked completed — not to the person who did it.',
  },
  TASK_REOPENED: {
    title: 'Task reopened',
    who: 'To the creator and the assignee',
    when: 'When a completed task is reopened, with the reason.',
  },
  TASK_COMMENTED: {
    title: 'New comment',
    who: 'To the creator and the assignee',
    when: 'When someone else comments on the task.',
  },
  TASK_DUE_SOON: {
    title: 'Task due soon',
    who: 'To the assignee',
    when: 'Once, when an open task gets close to its due time.',
    lead: true,
  },
  TASK_OVERDUE: {
    title: 'Task overdue',
    who: 'To the assignee (and optionally their manager)',
    when: 'Once a day while an open task is past its due time.',
    manager: true,
  },
  DAILY_REPORT_MISSING: {
    title: 'Daily update missing',
    who: 'To the employee',
    when: 'Once per missing day, after the daily deadline plus grace period (set in Settings). Off while no deadline is set.',
  },
  DAILY_REPORT_ESCALATION: {
    title: 'Missing daily update — tell the manager',
    who: 'To the direct manager',
    when: 'Once per missing day, this long after the deadline, if the update is still missing.',
    escalation: true,
  },
  PROJECT_LEAD_ASSIGNED: {
    title: 'You are now a project Lead',
    who: 'To the new Lead',
    when: 'When an Admin makes someone a Lead, when a sub-project is created with them as a Lead, or when they become a project’s owner (not when you do it yourself).',
  },
  TASK_APPROVAL_REQUESTED: {
    title: 'Task waiting for approval',
    who: 'To the person chosen in “Assigned by”',
    when: 'When an Employee creates a task and chooses them, changes the choice to them, or sends a rejected task again.',
  },
  TASK_APPROVED: {
    title: 'Task approved',
    who: 'To the employee who created the task',
    when: 'When the approver (or an Admin) approves it.',
  },
  TASK_REJECTED: {
    title: 'Task rejected',
    who: 'To the employee who created the task',
    when: 'When the approver (or an Admin) rejects it, with the reason.',
  },
  TASK_APPROVAL_REMINDER: {
    title: 'Task still waiting for approval',
    who: 'To the person chosen in “Assigned by”',
    when: 'Once, when a task has been waiting for 2 working days (the company’s working days and holidays).',
  },
  HR_REQUEST_WAITING: {
    title: 'HR request waiting for approval',
    who: 'To the approvers of the current step (and their delegates)',
    when: 'When a request is sent, and again when it moves to the next approval step.',
  },
  HR_REQUEST_DECIDED: {
    title: 'HR request decided',
    who: 'To the person who made the request',
    when: 'When the request is approved (and applied) or rejected, with the remark.',
  },
  HR_REQUEST_REMINDER: {
    title: 'HR request still waiting',
    who: 'To the approvers of the current step (and their delegates)',
    when: 'Again every interval while a request waits at the same step.',
    escalation: true,
    escalationLabel: 'Remind every (minutes)',
  },
  DOCUMENT_REVIEW_WAITING: {
    title: 'Document waiting for review',
    who: 'To HR who manage the person’s documents',
    when: 'When an employee uploads a document that HR must check.',
  },
  DOCUMENT_EXPIRING: {
    title: 'Document expiring',
    who: 'To HR, and to the person for documents they can see',
    when: 'Once before the expiry date (the lead time) and once on the day it expires.',
    lead: true,
    leadLabel: 'Remind before expiry (minutes; 43200 = 30 days)',
  },
  OPERATIONAL_ALERT: {
    title: 'Operational alert',
    who: 'To the people responsible (biometric, request setup or payroll access)',
    when: 'Once, when an alert opens (collector offline, uploads failing, backlog, payroll not locked…).',
  },
};

/** Email attempt results in the email log (NOT-003). */
export const DELIVERY_STATUS = {
  SENT: { label: 'Sent', tone: 'success' },
  SENDING: { label: 'Sending', tone: 'info' },
  FAILED: { label: 'Failed — will retry', tone: 'warning' },
  GAVE_UP: { label: 'Gave up', tone: 'danger' },
  SKIPPED: { label: 'Not sent', tone: 'neutral' },
};

/** Why an email was not sent, or a known error. */
export const SKIP_REASONS = {
  EMAIL_OFF: 'Email is off for this notification',
  PREFERENCE_OFF: 'The person chose no email for this',
  RECIPIENT_INACTIVE: 'The person is inactive',
  INTERRUPTED: 'The worker stopped while sending',
  EAUTH: 'The mail server refused the user name or password (EAUTH)',
  ECONNECTION: 'Could not connect to the mail server (ECONNECTION)',
  ETIMEDOUT: 'The mail server did not answer in time (ETIMEDOUT)',
  ESOCKET: 'The connection to the mail server failed — check the server, port and security (ESOCKET)',
  EDNS: 'The mail server name could not be found (EDNS)',
  EENVELOPE: 'The mail server refused the sender or recipient address (EENVELOPE)',
  EMESSAGE: 'The mail server refused the message (EMESSAGE)',
};
