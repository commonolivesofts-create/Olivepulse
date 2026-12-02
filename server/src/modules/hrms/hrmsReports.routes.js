import { Router } from 'express';
import { z } from 'zod';
import { requirePermission } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import { sendSuccess } from '../../utils/response.js';
import * as reports from './hrmsReports.service.js';
import * as monthly from './monthlyReports.service.js';
import * as summary from './attendanceSummary.service.js';
import * as deductions from './deductionReport.service.js';
import * as overview from './monthOverview.service.js';
import * as pay from '../payroll/payrollReports.service.js';
import { AppError } from '../../utils/AppError.js';
import { isValidDate } from '../../utils/workTime.js';

const id = z.coerce.number().int().positive();
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use the format YYYY-MM.');
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD.')
  .refine(isValidDate, 'Enter a real date.');
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Sends a made file as a download (never cached). */
export function sendFile(res, { buffer, name }, type = XLSX) {
  res.set({
    'Content-Type': type,
    'Content-Disposition': `attachment; filename="${name}"`,
    'Cache-Control': 'private, no-store',
  });
  res.send(buffer);
}

/** Stage 14 routes: HRMS dashboard and reports. */
export function createHrmsReportsRouter() {
  const router = Router();
  const v = (req) => req.validated;

  router.get(
    '/hrms/dashboard',
    requirePermission('attendance.view_team'),
    validate({ query: z.object({ entityId: id }).strict() }),
    async (req, res) => {
      sendSuccess(res, { data: await reports.getDashboard(req.auth, v(req).query) });
    },
  );
  // Dashboard enhancement — the selected entity's month (same counting as the reports).
  router.get(
    '/hrms/dashboard/month',
    requirePermission('attendance.view_team'),
    validate({
      query: z
        .object({
          entityId: id,
          year: z.coerce.number().int().min(2000).max(2100),
          month: z.coerce.number().int().min(1).max(12),
        })
        .strict(),
    }),
    async (req, res) => {
      sendSuccess(res, { data: await overview.monthOverview(req.auth, v(req).query) });
    },
  );
  router.get(
    '/hrms/reports/people',
    requirePermission('employee_hr.view'),
    validate({
      query: z
        .object({
          entityId: id,
          status: z.enum(['ACTIVE']).optional(), // kept for old links; only active people are listed
          departmentId: id.optional(),
          locationId: id.optional(),
          designationId: id.optional(),
          format: z.enum(['json', 'xlsx']).optional(),
        })
        .strict(),
    }),
    async (req, res) => {
      const query = v(req).query;
      if (query.format === 'xlsx') return sendFile(res, await reports.peopleReportXlsx(req.auth, query));
      sendSuccess(res, { data: await reports.peopleReport(req.auth, query) });
    },
  );

  // Stage 14B — attendance summaries (rows 173, 175).
  router.get(
    '/attendance/reports/monthly',
    requirePermission('attendance_reports.view'),
    validate({
      query: z.object({ entityId: id, month, format: z.enum(['json', 'xlsx', 'pdf']).optional() }).strict(),
    }),
    async (req, res) => {
      const { format, ...query } = v(req).query;
      if (format === 'xlsx' || format === 'pdf') {
        const file = await monthly.monthlySummaryFile(req.auth, query, format);
        return sendFile(res, file, file.type);
      }
      sendSuccess(res, { data: await monthly.monthlySummary(req.auth, query) });
    },
  );
  // Enhancement stage 1 — attendance summary and detailed daily (admin: one entity; employee: own records only).
  const year = z.coerce.number().int().min(2000).max(2100);
  const reportMonth = z.coerce.number().int().min(1).max(12).optional();
  const fileFormat = z.enum(['json', 'xlsx', 'pdf']).optional();
  const adminReport = z
    .object({
      entityId: id,
      year,
      month: reportMonth,
      employeeId: id.optional(),
      groupBy: z.enum(['employee', 'month']).optional(),
      sort: z.enum(['name', 'code']).optional(),
      order: z.enum(['asc', 'desc']).optional(),
      page: z.coerce.number().int().min(1).optional(),
      pageSize: z.coerce.number().int().min(1).max(100).optional(),
      format: fileFormat,
    })
    .strict();
  const ownReport = z.object({ year, month: reportMonth, format: fileFormat }).strict();
  const report = (path, permission, schema, data, makeFile) =>
    router.get(path, permission, validate({ query: schema }), async (req, res) => {
      const { format, ...query } = v(req).query;
      if (format === 'xlsx' || format === 'pdf') {
        const made = await makeFile(req.auth, query, format);
        return sendFile(res, made, made.type);
      }
      const { meta, ...result } = await data(req.auth, query);
      sendSuccess(res, { data: result, meta });
    });
  const reportsView = requirePermission('attendance_reports.view');
  const ownView = requirePermission('attendance.view_own');
  router.get(
    '/attendance/reports/employees',
    reportsView,
    validate({ query: z.object({ entityId: id, year }).strict() }),
    async (req, res) => {
      sendSuccess(res, { data: await summary.reportEmployees(req.auth, v(req).query) });
    },
  );
  report(
    '/attendance/reports/summary',
    reportsView,
    adminReport,
    summary.attendanceSummary,
    summary.attendanceSummaryFile,
  );
  report('/attendance/reports/daily', reportsView, adminReport, summary.dailyAttendance, summary.dailyAttendanceFile);
  report('/me/attendance-reports/summary', ownView, ownReport, summary.mySummary, summary.mySummaryFile);
  report('/me/attendance-reports/daily', ownView, ownReport, summary.myDaily, summary.myDailyFile);

  // Enhancement stage 2 — deduction report: payroll figures, so payroll users only (files also need export).
  const exportCheck = (makeFile) => (auth, query, format) => {
    if (!auth.permissions.has('payroll_runs.export')) {
      throw new AppError(403, 'FORBIDDEN', 'You do not have permission to export payroll reports.');
    }
    return makeFile(auth, query, format);
  };
  report(
    '/attendance/reports/deductions',
    requirePermission('payroll_runs.view'),
    adminReport,
    deductions.deductionReport,
    exportCheck(deductions.deductionReportFile),
  );
  report(
    '/me/deduction-reports',
    requirePermission('payslips.view_own'),
    ownReport,
    deductions.myDeductions,
    deductions.myDeductionsFile,
  );

  router.get(
    '/attendance/reports/off-day-work',
    requirePermission('attendance_reports.view'),
    validate({
      query: z.object({ entityId: id, from: date, to: date, format: z.enum(['json', 'xlsx']).optional() }).strict(),
    }),
    async (req, res) => {
      const { format, ...query } = v(req).query;
      if (query.to < query.from)
        throw new AppError(400, 'VALIDATION_ERROR', 'The end date cannot be before the start date.');
      if (format === 'xlsx') return sendFile(res, await monthly.offDayWorkFile(req.auth, query));
      sendSuccess(res, { data: await monthly.offDayWork(req.auth, query) });
    },
  );

  // Stage 14B — payroll reports (rows 178, 179): payroll users only; files also need the export permission.
  const payrollReport = (path, data, file) =>
    router.get(
      path,
      requirePermission('payroll_runs.view'),
      validate({
        query: z
          .object({ entityId: id, from: month, to: month, format: z.enum(['json', 'xlsx', 'pdf']).optional() })
          .strict(),
      }),
      async (req, res) => {
        const { format, ...query } = v(req).query;
        if (format === 'xlsx' || format === 'pdf') {
          if (!req.auth.permissions.has('payroll_runs.export')) {
            throw new AppError(403, 'FORBIDDEN', 'You do not have permission to export payroll reports.');
          }
          const made = await file(req.auth, query, format);
          return sendFile(res, made, made.type);
        }
        sendSuccess(res, { data: await data(req.auth, query) });
      },
    );
  payrollReport('/payroll/reports/deductions', pay.deductionReport, pay.deductionReportFile);
  payrollReport('/payroll/reports/statutory', pay.statutoryReport, pay.statutoryReportFile);

  return router;
}
