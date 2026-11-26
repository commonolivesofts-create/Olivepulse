/**
 * Email templates (NOT-002, NOT-003, decisions D-65, D-66). Admins can change the subject and text of each
 * notification email. To keep private data out of emails — which can be forwarded, read on shared screens or
 * stored by mail providers — templates may only use a few safe placeholders: no task titles, names of other
 * people, comments or report contents. The full details are behind the link, after signing in.
 */

export const APP_NAME = 'OlivePulse';

/** Placeholders allowed in the subject and in the text. */
export const SUBJECT_PLACEHOLDERS = ['appName'];
export const BODY_PLACEHOLDERS = ['appName', 'firstName', 'link', 'workDate'];

const greeting = 'Hello {{firstName}},\n\n';

/** Default email per event. `email` = sent by email by default (the Admin can change it). */
export const DEFAULT_EMAILS = {
  TASK_ASSIGNED: {
    email: true,
    subject: '{{appName}}: you have a new task',
    body: `${greeting}A task has been assigned to you.\n\nOpen it here: {{link}}`,
  },
  TASK_COMPLETED: {
    email: false,
    subject: '{{appName}}: a task was completed',
    body: `${greeting}A task you are involved in was marked completed.\n\nSee it here: {{link}}`,
  },
  TASK_REOPENED: {
    email: false,
    subject: '{{appName}}: a task was reopened',
    body: `${greeting}A task you are involved in was reopened.\n\nSee why here: {{link}}`,
  },
  TASK_COMMENTED: {
    email: false,
    subject: '{{appName}}: new comment on a task',
    body: `${greeting}Someone commented on a task you are involved in.\n\nRead it here: {{link}}`,
  },
  TASK_DUE_SOON: {
    email: true,
    subject: '{{appName}}: a task is due soon',
    body: `${greeting}One of your tasks is due soon.\n\nOpen it here: {{link}}`,
  },
  TASK_OVERDUE: {
    email: true,
    subject: '{{appName}}: a task is overdue',
    body: `${greeting}One of your tasks is past its due time.\n\nOpen it here: {{link}}`,
  },
  DAILY_REPORT_MISSING: {
    email: true,
    subject: '{{appName}}: your daily update is missing',
    body: `${greeting}Your daily update for {{workDate}} has not been submitted yet.\n\nWrite it here: {{link}}`,
  },
  DAILY_REPORT_ESCALATION: {
    email: true,
    subject: '{{appName}}: a daily update in your team is missing',
    body: `${greeting}A daily update for {{workDate}} from someone in your team is still missing.\n\nSee who: {{link}}`,
  },
  PROJECT_LEAD_ASSIGNED: {
    email: true,
    subject: '{{appName}}: you are now a project Lead',
    body: `${greeting}You have been made a Lead of a project. You can now plan its tasks and give them to anyone.\n\nOpen the project here: {{link}}`,
  },
  // D-126, D-131: approval of tasks created by Employees.
  TASK_APPROVAL_REQUESTED: {
    email: true,
    subject: '{{appName}}: a task is waiting for your approval',
    body: `${greeting}Someone created a task and chose you to approve it.\n\nApprove or reject it here: {{link}}`,
  },
  TASK_APPROVED: {
    email: true,
    subject: '{{appName}}: your task was approved',
    body: `${greeting}A task you created was approved. You can start working on it.\n\nOpen it here: {{link}}`,
  },
  TASK_REJECTED: {
    email: true,
    subject: '{{appName}}: your task was not approved',
    body: `${greeting}A task you created was rejected. Read the reason, change the task if needed and send it again.\n\nOpen it here: {{link}}`,
  },
  TASK_APPROVAL_REMINDER: {
    email: true,
    subject: '{{appName}}: a task is still waiting for your approval',
    body: `${greeting}A task has been waiting for your approval for two working days.\n\nApprove or reject it here: {{link}}`,
  },
  HR_REQUEST_WAITING: {
    email: true,
    subject: '{{appName}}: a request is waiting for your approval',
    body: `${greeting}An HR request is waiting for your decision.\n\nOpen it here: {{link}}`,
  },
  HR_REQUEST_DECIDED: {
    email: true,
    subject: '{{appName}}: your request was decided',
    body: `${greeting}Your HR request was approved or rejected.\n\nSee the outcome here: {{link}}`,
  },
  HR_REQUEST_REMINDER: {
    email: true,
    subject: '{{appName}}: reminder — a request is still waiting for you',
    body: `${greeting}An HR request is still waiting for your decision.\n\nOpen it here: {{link}}`,
  },
  DOCUMENT_REVIEW_WAITING: {
    email: true,
    subject: '{{appName}}: a document is waiting for review',
    body: `${greeting}An employee uploaded a document that needs your review.\n\nOpen it here: {{link}}`,
  },
  DOCUMENT_EXPIRING: {
    email: true,
    subject: '{{appName}}: a document is expiring',
    body: `${greeting}A document is about to expire or has expired today.\n\nSee it here: {{link}}`,
  },
  OPERATIONAL_ALERT: {
    email: true,
    subject: '{{appName}}: an HRMS alert needs attention',
    body: `${greeting}An operational alert was raised (for example a collector offline or payroll not locked).\n\nSee the alerts here: {{link}}`,
  },
};

const PLACEHOLDER = /\{\{\s*([a-zA-Z]+)\s*\}\}/g;

/** Field errors for a template ({ emailSubject?, emailBody? }), or {} when it is fine. */
export function templateErrors({ subject, body }) {
  const errors = {};
  const unknown = (text, allowed) =>
    [...text.matchAll(PLACEHOLDER)].map((m) => m[1]).filter((name) => !allowed.includes(name));
  const badSubject = unknown(subject, SUBJECT_PLACEHOLDERS);
  if (badSubject.length) {
    errors.emailSubject = `The subject can only use {{appName}}, so it never shows private details (found {{${badSubject[0]}}}).`;
  }
  const badBody = unknown(body, BODY_PLACEHOLDERS);
  if (badBody.length) {
    errors.emailBody = `Unknown placeholder {{${badBody[0]}}}. You can use ${BODY_PLACEHOLDERS.map((p) => `{{${p}}}`).join(', ')}.`;
  }
  return errors;
}

const fill = (text, values) => text.replace(PLACEHOLDER, (match, name) => values[name] ?? '');

/**
 * The email for one notification. A fixed footer (not editable) says why it was sent and where to change it.
 * @param {{ subject: string, body: string }} template
 * @param {{ firstName: string, link: string, workDate?: string, appUrl: string }} values
 */
export function renderEmail(template, { firstName, link, workDate, appUrl }) {
  const values = { appName: APP_NAME, firstName, link, workDate: workDate ?? '' };
  const subject = fill(template.subject, { appName: APP_NAME })
    .replace(/[\r\n]+/g, ' ')
    .trim();
  const footer =
    `\n\n—\nYou get this email because of your ${APP_NAME} notification settings. ` +
    `Choose which emails you get: ${appUrl}/me/notifications\nThis is an automatic message; replies are not read.`;
  return { subject, text: `${fill(template.body, values).trim()}${footer}` };
}
