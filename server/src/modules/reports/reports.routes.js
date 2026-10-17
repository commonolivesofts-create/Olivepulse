import { Router } from 'express';
import { z } from 'zod';
import { requirePermission } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import { recordAudit } from '../../services/audit.service.js';
import { AppError } from '../../utils/AppError.js';
import { sendSuccess } from '../../utils/response.js';
import { isValidDate } from '../../utils/workTime.js';
import { DAY_GROUPS } from './compliance.report.js';
import { sendCsv, toCsv } from './csv.js';
import { filterOptions } from './people.js';
import { PRESETS } from './period.js';
import * as reports from './reports.service.js';
import { pageOf, sortRows } from './table.js';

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

/** The filters as they are recorded with an export (no personal data, only what was asked for). */
const filtersOf = (query, period) => ({
  period: query.period,
  from: period.from,
  to: period.to,
  managerId: query.managerId ?? null,
  employeeId: query.employeeId ?? null,
  ...(query.group ? { group: query.group } : {}),
  ...(query.kind ? { kind: query.kind } : {}),
});

/**
 * Sends a report: one sorted page as JSON (with totals over all rows), or every row as CSV (D-79, D-80).
 * The CSV needs reports.export, is rate-limited and is recorded in the audit log.
 */
async function respond(req, res, code, build, params = {}) {
  const query = req.validated.query;
  const exporting = query.format === 'csv';
  if (exporting && !req.auth.permissions.has('reports.export')) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have permission to download reports.');
  }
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
    await recordAudit({
      actorUserId: req.auth.user.id,
      requestId: req.id,
      action: 'REPORT_EXPORTED',
      resourceType: 'report',
      resourceId: code,
      newValue: { format: 'csv', rows: rows.length, ...filtersOf(query, report.period) },
    });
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
    sendSuccess(res, { data: { people: await filterOptions(req.auth), scope: req.auth.role.dataScope } });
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

  return router;
}
