import { sequelize, Employee, Project, SystemSetting, Task, User } from '../../database/models/index.js';
import { recordAudit } from '../../services/audit.service.js';
import { APP_NAME } from '../../services/emailTemplates.js';
import { sendMail } from '../../services/mail/mail.service.js';
import { AppError } from '../../utils/AppError.js';
import { logger } from '../../utils/logger.js';
import { formatWorkDate } from '../../utils/workTime.js';

/**
 * "Email report" (decisions D-133 … D-141): the CSV that "Download CSV" would give, sent at once to one person from
 * the Admin's list, or to an address in an allowed domain. Nothing is queued or stored: the dialog says right away
 * whether it was sent (D-136). The email text names the report, period and filters; the data is only in the
 * attachment (D-137 — the one email allowed to show names, unlike D-66).
 */

const RECIPIENTS_KEY = 'reports.email_recipients';
const DOMAINS_KEY = 'reports.email_allowed_domains';
// D-135 (option B): the list starts empty — an Admin fills it in; the company domain is allowed for "Other…".
const DEFAULTS = { [RECIPIENTS_KEY]: [], [DOMAINS_KEY]: ['olivesofts.com'] };

/** D-138: the largest CSV that is emailed (about 6.7 MB once encoded, under the usual 10 MB limit). */
export const MAX_EMAIL_CSV_BYTES = 5 * 1024 * 1024;

/** Report names as the tabs show them. */
export const REPORT_TITLES = {
  daily_compliance: 'Daily submission register',
  daily_compliance_days: 'Daily submission register — days',
  employee_work_summary: 'Employee work summary',
  employee_tasks: 'Employee tasks',
  employee_blockers: 'Employee blockers',
  task_performance: 'Task performance',
  project_progress: 'Project progress',
  team_capacity: 'Team capacity',
  activity: 'Activity',
};

const MIB = 1024 * 1024;
const megabytes = (bytes) => `${(bytes / MIB).toFixed(1)} MB`;

// ---------- The setting (Settings → Reports) ----------

export async function getReportSettings() {
  const rows = await SystemSetting.findAll({ where: { settingKey: [RECIPIENTS_KEY, DOMAINS_KEY] } });
  const byKey = new Map(rows.map((row) => [row.settingKey, row.valueJson]));
  const value = (key) => (byKey.has(key) ? byKey.get(key) : DEFAULTS[key]);
  return { emailRecipients: value(RECIPIENTS_KEY), allowedDomains: value(DOMAINS_KEY) };
}

/** Saves the recipient list and the allowed domains; audited (old → new). */
export async function updateReportSettings(auth, { emailRecipients, allowedDomains }, req) {
  const current = await getReportSettings();
  const next = {
    emailRecipients: emailRecipients ?? current.emailRecipients,
    allowedDomains: allowedDomains ?? current.allowedDomains,
  };
  if (JSON.stringify(next) === JSON.stringify(current)) return current;
  await sequelize.transaction(async (transaction) => {
    for (const [key, value] of [
      [RECIPIENTS_KEY, next.emailRecipients],
      [DOMAINS_KEY, next.allowedDomains],
    ]) {
      const json = JSON.stringify(value);
      await sequelize.query(
        `INSERT INTO system_settings (setting_key, value_json, changed_by_user_id) VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE value_json = ?, changed_by_user_id = ?, updated_at = CURRENT_TIMESTAMP(3)`,
        { replacements: [key, json, auth.user.id, json, auth.user.id], transaction },
      );
    }
    await recordAudit(
      {
        actorUserId: auth.user.id,
        requestId: req.id,
        action: 'REPORT_SETTINGS_CHANGED',
        resourceType: 'setting',
        resourceId: 'report_email',
        oldValue: current,
        newValue: next,
      },
      transaction,
    );
  });
  return getReportSettings();
}

// ---------- Who may receive it (D-135) ----------

/**
 * The chosen recipient: someone on the Admin's list, or ("Other…") any address in an allowed domain.
 * @returns {Promise<{ name: string|null, email: string }>}
 */
export async function checkedRecipient(address) {
  const email = String(address ?? '')
    .trim()
    .toLowerCase();
  const { emailRecipients, allowedDomains } = await getReportSettings();
  const listed = emailRecipients.find((person) => person.email.toLowerCase() === email);
  if (listed) return { name: listed.name, email };
  const domain = email.split('@')[1] ?? '';
  if (!allowedDomains.some((allowed) => allowed.toLowerCase() === domain)) {
    const list = allowedDomains.map((d) => `@${d}`).join(' or ');
    throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', [
      {
        field: 'to',
        message: list
          ? `Choose someone from the list, or an address ending in ${list}.`
          : 'Choose someone from the list.',
      },
    ]);
  }
  return { name: null, email };
}

// ---------- The email text (D-137) ----------

const PLAIN = {
  status: { open: 'open', closed: 'completed, cancelled or rejected' },
  due: { overdue: 'overdue', next7: 'due in the next 7 days', none: 'no due date' },
  estimate: { none: 'no estimate' },
  when: { any: 'any time (not only active in the period)' },
  archived: { archived: 'archived only', all: 'active and archived' },
  kind: { assigned: 'assigned', completed: 'completed', overdue: 'overdue' },
};
const LABELS = {
  managerId: 'Team of',
  employeeId: 'Person',
  ownerId: 'Owner',
  memberId: 'Member',
  actorEmployeeId: 'Done by',
  projectId: 'Project',
  taskId: 'Task',
  status: 'Status',
  priority: 'Priority',
  due: 'Due',
  estimate: 'Estimate',
  dueFrom: 'Due from',
  dueTo: 'Due until',
  when: 'Tasks',
  archived: 'Projects',
  group: 'Days',
  kind: 'Which tasks',
  action: 'Event',
};
const IGNORED = new Set(['period', 'from', 'to', 'sort', 'order', 'page', 'limit', 'format']);
const DEFAULT_VALUES = { when: 'period', archived: 'active', group: 'all' };

/** The filters in plain words, e.g. "Project: WEB · Website relaunch; Status: open". */
export async function describeFilters(query, params = {}) {
  const parts = [];
  const name = async (id) => (await Employee.findByPk(id, { attributes: ['displayName'] }))?.displayName ?? `#${id}`;
  const entries = [...(params.employeeId ? [['employeeId', params.employeeId]] : []), ...Object.entries(query)];
  for (const [key, value] of entries) {
    if (IGNORED.has(key) || value === undefined || value === null || value === '' || DEFAULT_VALUES[key] === value) {
      continue;
    }
    let text = PLAIN[key]?.[value] ?? String(value);
    if (['managerId', 'employeeId', 'ownerId', 'memberId', 'actorEmployeeId'].includes(key)) text = await name(value);
    if (key === 'projectId') {
      const project = value === 'none' ? null : await Project.findByPk(value, { attributes: ['projectCode', 'name'] });
      text = project ? `${project.projectCode} · ${project.name}` : 'no project';
    }
    if (key === 'taskId') text = (await Task.findByPk(value, { attributes: ['taskNo'] }))?.taskNo ?? `#${value}`;
    if (key === 'priority' || key === 'status') text = text.toLowerCase().replaceAll('_', ' ');
    parts.push(`${LABELS[key] ?? key}: ${text}`);
  }
  return parts.length ? parts.join('; ') : 'none';
}

function emailText({ sender, title, period, filters, rows, filename }) {
  const range =
    period.from === period.to
      ? formatWorkDate(period.from)
      : `${formatWorkDate(period.from)} – ${formatWorkDate(period.to)}`;
  return [
    'Hello,',
    '',
    `${sender} sent you the "${title}" report from ${APP_NAME}.`,
    '',
    `Period: ${range}`,
    `Filters: ${filters}`,
    `Rows: ${rows}`,
    '',
    `The report is attached as a CSV file (${filename}). It holds the rows ${sender} can see in ${APP_NAME}.`,
    '',
  ].join('\n');
}

// ---------- Sending ----------

/**
 * Emails a report CSV that the caller built exactly like the download (same report, filters, sorting, scope).
 * Throws a clear error when it is too large or the email cannot be sent; every attempt is audited without the data.
 */
export async function emailReport(req, { code, csv, filename, rows, period, query, params, to }) {
  const recipient = await checkedRecipient(to);
  const bytes = Buffer.byteLength(csv, 'utf8');
  if (bytes > MAX_EMAIL_CSV_BYTES) {
    throw new AppError(
      413,
      'REPORT_TOO_LARGE',
      `This report is too large to email (${megabytes(bytes)}; the most is ${megabytes(MAX_EMAIL_CSV_BYTES)}). Download the CSV instead.`,
    );
  }
  const title = REPORT_TITLES[code] ?? code;
  const sender = await User.findByPk(req.auth.user.id, {
    include: [{ model: Employee, as: 'employee', attributes: ['displayName'] }],
  });
  const senderName = sender?.employee?.displayName ?? 'Someone';
  const filters = await describeFilters(query, params);
  const audit = (result, errorCode = null) =>
    recordAudit({
      actorUserId: req.auth.user.id,
      requestId: req.id,
      action: 'REPORT_EMAILED',
      resourceType: 'report',
      resourceId: code,
      newValue: {
        recipient: recipient.email,
        rows,
        filters,
        from: period.from,
        to: period.to,
        result,
        ...(errorCode ? { errorCode } : {}),
      },
    });

  try {
    await sendMail({
      to: recipient.email,
      subject: `${APP_NAME}: ${title} report`,
      text: emailText({ sender: senderName, title, period, filters, rows, filename }),
      attachments: [{ filename, content: csv, contentType: 'text/csv; charset=utf-8' }],
      devNote: `Report "${title}" (${rows} rows) for ${recipient.email}`,
    });
  } catch (err) {
    logger.warn({ err, report: code }, 'Report email failed');
    await audit('failed', err.code ?? 'ERROR');
    throw new AppError(
      502,
      'EMAIL_FAILED',
      `The email could not be sent${err.code ? ` (${err.code})` : ''}. Try again, or download the CSV instead.`,
    );
  }
  await audit('sent');
  return { recipient, rows, title };
}
