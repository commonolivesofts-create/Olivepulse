import { Router } from 'express';
import { z } from 'zod';
import { requirePermission } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import { sendSuccess } from '../../utils/response.js';
import { isValidDate } from '../../utils/workTime.js';
import * as months from './attendanceMonths.service.js';
import * as reports from './attendanceReports.service.js';

const id = z.coerce.number().int().positive();
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use the format YYYY-MM.');
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD.')
  .refine(isValidDate, 'Enter a real date.');
const monthBody = { body: z.object({ entityId: id, month }).strict() };
const reopenBody = {
  body: z
    .object({
      entityId: id,
      month,
      reason: z
        .string({ message: 'Give the reason for reopening.' })
        .trim()
        .min(3, 'Give the reason for reopening.')
        .max(500, 'Use at most 500 characters.'),
    })
    .strict(),
};
const format = z.enum(['json', 'xlsx']).default('json');
const reportQuery = (extra = {}) => ({ query: z.object({ entityId: id, from: date, to: date, format, ...extra }) });

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
function sendXlsx(res, buffer, name) {
  res.set({
    'Content-Type': XLSX,
    'Content-Length': String(buffer.length),
    'Content-Disposition': `attachment; filename="${name}"`,
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(buffer);
}

/** Stage 7F routes: month approval and lock, processing history, attendance reports. */
export function createAttendanceMonthsRouter() {
  const router = Router();
  const v = (req) => req.validated;
  const approve = requirePermission('attendance_months.approve');

  router.get(
    '/attendance/months',
    approve,
    validate({ query: z.object({ entityId: id, year: z.coerce.number().int().min(2000).max(2100) }) }),
    async (req, res) => {
      sendSuccess(res, { data: await months.listMonths(req.auth, v(req).query) });
    },
  );
  router.get(
    '/attendance/months/status',
    approve,
    validate({ query: z.object({ entityId: id, month }) }),
    async (req, res) => {
      sendSuccess(res, { data: await months.getMonthStatus(req.auth, v(req).query) });
    },
  );
  router.post('/attendance/months/approve', approve, validate(monthBody), async (req, res) => {
    sendSuccess(res, { data: await months.approveMonth(req.auth, v(req).body, req), message: 'Month approved.' });
  });
  router.post('/attendance/months/lock', approve, validate(monthBody), async (req, res) => {
    sendSuccess(res, { data: await months.lockMonth(req.auth, v(req).body, req), message: 'Month locked.' });
  });
  router.post(
    '/attendance/months/reopen',
    requirePermission('attendance_months.reopen'),
    validate(reopenBody),
    async (req, res) => {
      sendSuccess(res, { data: await months.reopenMonth(req.auth, v(req).body, req), message: 'Month reopened.' });
    },
  );

  router.get('/attendance/processing', requirePermission('attendance.recalculate'), async (req, res) => {
    sendSuccess(res, { data: await months.getProcessing(req.auth) });
  });
  router.put(
    '/attendance/processing/settings',
    requirePermission('attendance.recalculate'),
    validate({ body: z.object({ nightlyEnabled: z.boolean() }).strict() }),
    async (req, res) => {
      await months.setNightly(v(req).body.nightlyEnabled, req);
      sendSuccess(res, {
        data: await months.getProcessing(req.auth),
        message: v(req).body.nightlyEnabled ? 'Nightly calculation switched on.' : 'Nightly calculation switched off.',
      });
    },
  );

  router.get(
    '/attendance/reports/days',
    requirePermission('attendance_reports.view'),
    validate(reportQuery({ type: z.enum(reports.EXCEPTION_TYPES).optional() })),
    async (req, res) => {
      const query = v(req).query;
      const data = await reports.attendanceRows(req.auth, query);
      if (query.format === 'json') return sendSuccess(res, { data });
      const title = query.type ? `Attendance ${query.type}` : 'Attendance';
      const buffer = await reports.toWorkbook(title, reports.DAY_COLUMNS, data.rows);
      return sendXlsx(
        res,
        buffer,
        `attendance-${query.type ?? 'days'}-${data.entity.code}-${query.from}-${query.to}.xlsx`,
      );
    },
  );
  router.get(
    '/attendance/reports/corrections',
    requirePermission('attendance_reports.view'),
    validate(reportQuery()),
    async (req, res) => {
      const query = v(req).query;
      const data = await reports.correctionRows(req.auth, query);
      if (query.format === 'json') return sendSuccess(res, { data });
      const buffer = await reports.toWorkbook('Corrections', reports.CORRECTION_COLUMNS, data.rows);
      return sendXlsx(res, buffer, `attendance-corrections-${data.entity.code}-${query.from}-${query.to}.xlsx`);
    },
  );

  return router;
}
