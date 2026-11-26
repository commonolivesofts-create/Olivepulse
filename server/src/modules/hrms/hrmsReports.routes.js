import { Router } from 'express';
import { z } from 'zod';
import { requirePermission } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import { sendSuccess } from '../../utils/response.js';
import * as reports from './hrmsReports.service.js';

const id = z.coerce.number().int().positive();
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
  router.get(
    '/hrms/reports/people',
    requirePermission('employee_hr.view'),
    validate({
      query: z
        .object({
          entityId: id,
          status: z.enum(['ACTIVE', 'INACTIVE', 'ALL']).optional(),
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

  return router;
}
