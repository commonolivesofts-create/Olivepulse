import { Router } from 'express';
import { z } from 'zod';
import { TASK_STATUSES } from '../../database/models/tasks.js';
import { requirePermission } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import { recordAudit } from '../../services/audit.service.js';
import { AppError } from '../../utils/AppError.js';
import { sendSuccess } from '../../utils/response.js';
import { isValidDate } from '../../utils/workTime.js';
import { DAY_GROUPS } from './compliance.report.js';
import { activityPage, activityRows } from './activity.report.js';
import { sendCsv, toCsv } from './csv.js';
import { dashboard } from './dashboard.js';
import { filterOptions } from './people.js';
import { PRESETS } from './period.js';
import * as reports from './reports.service.js';
import { emailReport, getReportSettings, updateReportSettings } from './reportEmail.js';
import { pageOf, sortRows } from './table.js';
import * as work from './work.reports.js';

const id = z.coerce.number().int().positive();
const date = z.string().refine(isValidDate, 'Use a real date in the format YYYY-MM-DD.');
const common = {
  period: z.enum(PRESETS, { message: 'Choose a period.' }).default('this_month'),
  from: date.optional(),
  to: date.optional(),
  managerId: id.optional(),
  employeeId: id.optional(),
  sort: z.string().max(30).optional(),
  order: z.enum(['asc', 'desc']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce
    .number()
    .int()
    .refine((n) => [25, 50, 100].includes(n), 'Use 25, 50 or 100 per page.')
    .default(25),
  // format=csv downloads every row instead of one page (D-79).
  format: z.enum(['json', 'csv']).default('json'),
};
const reportSchema = { query: z.object(common) };
const daysSchema = {
  query: z.object({ ...common, group: z.enum(Object.keys(DAY_GROUPS)).default('all') }),
};
const personSchema = { params: z.object({ employeeId: id }), query: z.object(common) };
const personTasksSchema = {
  params: z.object({ employeeId: id }),
  query: z.object({ ...common, kind: z.enum(reports.TASK_KINDS, { message: 'Choose which tasks.' }) }),
};

// Task performance (D-81): project, assignee (people filters), status, priority, due date.
const taskSchema = {
  query: z.object({
    ...common,
    projectId: id.or(z.literal('none')).optional(),
    status: z.enum(['open', 'closed', ...TASK_STATUSES]).optional(),
    priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).optional(),
    due: z.enum(['overdue', 'next7', 'none']).optional(),
    estimate: z.literal('none').optional(),
    dueFrom: date.optional(),
    dueTo: date.optional(),
    // "period" (default): tasks active in the period; "any": every task, e.g. from a project's numbers.
    when: z.enum(['period', 'any']).default('period'),
  }),
};
// Project progress (D-82): project, owner, member, archived.
const projectSchema = {
  query: z.object({
    ...common,
    projectId: id.optional(),
    ownerId: id.optional(),
    memberId: id.optional(),
    archived: z.enum(['active', 'archived', 'all']).default('active'),
  }),
};
// Activity/audit (D-84): employee (what happened to them), who did it, task or project, event type.
const activitySchema = {
  query: z.object({
    ...common,
    actorEmployeeId: id.optional(),
    taskId: id.optional(),
    projectId: id.optional(),
    action: z
      .string()
      .regex(/^[A-Z_]+$/)
      .max(80)
      .optional(),
  }),
};

// Everything that is a filter (not paging, sorting or the file format).
const NOT_FILTERS = new Set(['sort', 'order', 'page', 'limit', 'format', 'from', 'to']);

/** The filters as they are recorded with an export (no personal data, only what was asked for). */
const filtersOf = (query, period) => ({
  ...Object.fromEntries(Object.entries(query).filter(([key, value]) => !NOT_FILTERS.has(key) && value !== undefined)),
  from: period.from,
  to: period.to,
});

async function auditExport(req, code, rows, period) {
  await recordAudit({
    actorUserId: req.auth.user.id,
    requestId: req.id,
    action: 'REPORT_EXPORTED',
    resourceType: 'report',
    resourceId: code,
    newValue: { format: 'csv', rows, ...filtersOf(req.validated.query, period) },
  });
}

const assertMayExport = (req) => {
  if (req.validated.query.format === 'csv' && !req.auth.permissions.has('reports.export')) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have permission to download reports.');
  }
};

/** The report's rows in the order asked for (the screen, the download and the email all use this). */
const sortedRows = (report, query) =>
  sortRows(
    report.rows,
    report.sortColumns,
    report.sortColumns[query.sort] ? query.sort : report.defaultSort,
    query.order ?? report.defaultOrder ?? 'asc',
  );

/** The CSV file of a built report: exactly what "Download CSV" sends (D-79) and "Email report" attaches (D-134). */
const csvFile = (report, rows) => ({ csv: toCsv(report.csv.columns, rows), filename: report.csv.filename });

const buildReport = (req, build, params = {}) =>
  build(req.auth, ...(params.employeeId ? [params.employeeId] : []), req.validated.query);

const recipientSchema = z
  .object({
    to: z
      .string({ message: 'Choose who gets the report.' })
      .trim()
      .toLowerCase()
      .email('Enter a valid email address.')
      .max(254),
  })
  .strict();

/** The activity CSV (download and email): every event of the period, newest first. */
async function activityCsv(query) {
  const { period, items, columns, filename } = await activityRows(query);
  return { period, items, csv: toCsv(columns, items), filename };
}

/**
 * "Email report" (D-133 … D-141): the same report, built the same way as the download (same function, filters,
 * sorting and the sender's scope), attached as that same CSV and sent at once.
 */
async function emailRespond(req, res, code, file) {
  const { recipient, rows, title } = await emailReport(req, {
    code,
    ...file,
    query: req.validated.query,
    params: req.validated.params ?? {},
    to: req.validated.body.to,
  });
  const who = recipient.name ? `${recipient.name} (${recipient.email})` : recipient.email;
  sendSuccess(res, {
    data: { to: recipient.email, rows },
    message: `Report sent to ${who}: ${title}, ${rows} ${rows === 1 ? 'row' : 'rows'}.`,
  });
}

const domain = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/, 'Use a domain like olivesofts.com (without @).');
const reportSettingsSchema = {
  body: z
    .object({
      emailRecipients: z
        .array(
          z
            .object({
              name: z.string().trim().min(1, 'Enter a name.').max(100, 'Use at most 100 characters.'),
              email: z.string().trim().toLowerCase().email('Enter a valid email address.').max(254),
            })
            .strict(),
        )
        .max(20, 'Use at most 20 people.')
        .refine((list) => new Set(list.map((p) => p.email)).size === list.length, 'Each address only once.')
        .optional(),
      allowedDomains: z.array(domain).max(5, 'Use at most 5 domains.').optional(),
    })
    .strict(),
};

/**
 * Sends a report: one sorted page as JSON (with totals over all rows), or every row as CSV (D-79, D-80).
 * The CSV needs reports.export, is rate-limited and is recorded in the audit log.
 */
async function respond(req, res, code, build, params = {}) {
  const query = req.validated.query;
  const exporting = query.format === 'csv';
  assertMayExport(req);
  const report = await buildReport(req, build, params);
  if (!report.setup) return sendSuccess(res, { data: { setup: false } });

  const rows = sortedRows(report, query);
  if (exporting) {
    const { csv, filename } = csvFile(report, rows);
    await auditExport(req, code, rows.length, report.period);
    return sendCsv(res, filename, csv);
  }
  const { items, meta } = pageOf(rows, query);
  const { period } = report;
  return sendSuccess(res, {
    data: {
      setup: true,
      period: { preset: period.preset, from: period.from, to: period.to, today: period.today },
      ...(report.employee ? { employee: report.employee } : {}),
      ...(report.canReadReports !== undefined ? { canReadReports: report.canReadReports } : {}),
      ...(report.totals ? { totals: report.totals } : {}),
      rows: items,
    },
    meta,
  });
}

/** /reports (Stage 5A, spec 8.4). Permission here; the caller's data scope inside every report (D-75). */
export function createReportsRouter({ exportLimiter }) {
  const router = Router();
  const view = requirePermission('reports.view');
  // Only downloads are rate-limited; looking at a report page is not.
  const limitExports = (req, res, next) => (req.query.format === 'csv' ? exportLimiter(req, res, next) : next());

  router.get('/reports/options', view, async (req, res) => {
    const [people, projects] = await Promise.all([filterOptions(req.auth), work.projectOptions(req.auth)]);
    sendSuccess(res, { data: { people, projects, scope: req.auth.role.dataScope } });
  });

  // Every report tab: [path, audit code, request rules, report function]. Each gets the page and CSV download (GET)
  // and "Email report" (POST …/email), built by the same function, so the two files can never differ (D-134).
  const REPORTS = [
    ['/reports/daily-compliance', 'daily_compliance', reportSchema, reports.dailyCompliance],
    ['/reports/daily-compliance/days', 'daily_compliance_days', daysSchema, reports.dailyComplianceDays],
    ['/reports/employees', 'employee_work_summary', reportSchema, reports.workSummary],
    ['/reports/employees/:employeeId/tasks', 'employee_tasks', personTasksSchema, reports.personTasks],
    ['/reports/employees/:employeeId/blockers', 'employee_blockers', personSchema, reports.personBlockers],
    ['/reports/tasks', 'task_performance', taskSchema, work.taskPerformance],
    ['/reports/projects', 'project_progress', projectSchema, work.projectProgress],
    ['/reports/team-capacity', 'team_capacity', reportSchema, work.teamCapacity],
  ];
  // D-133: only people who may download may email; sending counts like a download (D-139).
  const mayExport = requirePermission('reports.export');
  for (const [path, code, schema, build] of REPORTS) {
    router.get(path, view, limitExports, validate(schema), (req, res) =>
      respond(req, res, code, build, req.validated.params ?? {}),
    );
    router.post(
      `${path}/email`,
      view,
      mayExport,
      exportLimiter,
      validate({ ...schema, body: recipientSchema }),
      async (req, res) => {
        const report = await buildReport(req, build, req.validated.params ?? {});
        if (!report.setup) throw new AppError(409, 'NOT_SET_UP', 'Reports start once the work calendar is set up.');
        const rows = sortedRows(report, req.validated.query);
        return emailRespond(req, res, code, { ...csvFile(report, rows), rows: rows.length, period: report.period });
      },
    );
  }

  // The recipients the "Email report" dialog offers (D-135).
  router.get('/reports/email-options', view, mayExport, async (req, res) => {
    const { emailRecipients, allowedDomains } = await getReportSettings();
    sendSuccess(res, { data: { recipients: emailRecipients, allowedDomains } });
  });

  // Role dashboards on the home page (5C, D-86): the same report functions, so the numbers match the reports.
  router.get('/reports/dashboard', view, async (req, res) => {
    sendSuccess(res, { data: await dashboard(req.auth) });
  });

  // The audit log is paged by the database (newest first), so this report has its own handler.
  router.get(
    '/reports/activity',
    requirePermission('audit.view'),
    limitExports,
    validate(activitySchema),
    async (req, res) => {
      assertMayExport(req);
      const query = req.validated.query;
      if (query.format === 'csv') {
        const { period, items, csv, filename } = await activityCsv(query);
        await auditExport(req, 'activity', items.length, period);
        return sendCsv(res, filename, csv);
      }
      const { period, items, meta } = await activityPage(query);
      return sendSuccess(res, {
        data: {
          setup: true,
          period: { preset: period.preset, from: period.from, to: period.to, today: period.today },
          rows: items,
        },
        meta,
      });
    },
  );

  router.post(
    '/reports/activity/email',
    requirePermission('audit.view'),
    mayExport,
    exportLimiter,
    validate({ ...activitySchema, body: recipientSchema }),
    async (req, res) => {
      const { period, items, csv, filename } = await activityCsv(req.validated.query);
      return emailRespond(req, res, 'activity', { csv, filename, rows: items.length, period });
    },
  );

  // ---------- Settings → Reports (D-135) ----------
  router.get('/admin/settings/reports', requirePermission('settings.view'), async (req, res) => {
    sendSuccess(res, { data: await getReportSettings() });
  });
  router.put(
    '/admin/settings/reports',
    requirePermission('settings.configure'),
    validate(reportSettingsSchema),
    async (req, res) => {
      sendSuccess(res, {
        data: await updateReportSettings(req.auth, req.validated.body, req),
        message: 'Report settings saved.',
      });
    },
  );

  return router;
}
