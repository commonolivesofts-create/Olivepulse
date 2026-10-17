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

/**
 * Sends a report: one sorted page as JSON (with totals over all rows), or every row as CSV (D-79, D-80).
 * The CSV needs reports.export, is rate-limited and is recorded in the audit log.
 */
async function respond(req, res, code, build, params = {}) {
  const query = req.validated.query;
  const exporting = query.format === 'csv';
  assertMayExport(req);
  const report = await build(req.auth, ...(params.employeeId ? [params.employeeId] : []), query);
  if (!report.setup) return sendSuccess(res, { data: { setup: false } });

  const rows = sortRows(
    report.rows,
    report.sortColumns,
    report.sortColumns[query.sort] ? query.sort : report.defaultSort,
    query.order ?? report.defaultOrder ?? 'asc',
  );
  if (exporting) {
    const csv = toCsv(report.csv.columns, rows);
    await auditExport(req, code, rows.length, report.period);
    return sendCsv(res, report.csv.filename, csv);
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

  router.get('/reports/daily-compliance', view, limitExports, validate(reportSchema), (req, res) =>
    respond(req, res, 'daily_compliance', reports.dailyCompliance),
  );
  router.get('/reports/daily-compliance/days', view, limitExports, validate(daysSchema), (req, res) =>
    respond(req, res, 'daily_compliance_days', reports.dailyComplianceDays),
  );
  router.get('/reports/employees', view, limitExports, validate(reportSchema), (req, res) =>
    respond(req, res, 'employee_work_summary', reports.workSummary),
  );
  router.get('/reports/employees/:employeeId/tasks', view, limitExports, validate(personTasksSchema), (req, res) =>
    respond(req, res, 'employee_tasks', reports.personTasks, req.validated.params),
  );
  router.get('/reports/employees/:employeeId/blockers', view, limitExports, validate(personSchema), (req, res) =>
    respond(req, res, 'employee_blockers', reports.personBlockers, req.validated.params),
  );

  // Role dashboards on the home page (5C, D-86): the same report functions, so the numbers match the reports.
  router.get('/reports/dashboard', view, async (req, res) => {
    sendSuccess(res, { data: await dashboard(req.auth) });
  });

  // ---------- Stage 5B ----------
  router.get('/reports/tasks', view, limitExports, validate(taskSchema), (req, res) =>
    respond(req, res, 'task_performance', work.taskPerformance),
  );
  router.get('/reports/projects', view, limitExports, validate(projectSchema), (req, res) =>
    respond(req, res, 'project_progress', work.projectProgress),
  );
  router.get('/reports/team-capacity', view, limitExports, validate(reportSchema), (req, res) =>
    respond(req, res, 'team_capacity', work.teamCapacity),
  );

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
        const { period, items, columns, filename } = await activityRows(query);
        const csv = toCsv(columns, items);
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

  return router;
}
