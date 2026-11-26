import { Router } from 'express';
import { z } from 'zod';
import { requirePermission } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import { sendSuccess } from '../../utils/response.js';
import { toWorkbook } from '../hrms/attendanceReports.service.js';
import * as approval from './payrollApproval.service.js';
import * as runs from './payrollRuns.service.js';

const id = z.coerce.number().int().positive();
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use the format YYYY-MM.');

/** Stage 10C routes: payroll months, readiness, calculation and the draft results (payroll_runs.*). */
export function createPayrollRunsRouter() {
  const router = Router();
  const v = (req) => req.validated;
  const view = requirePermission('payroll_runs.view');
  const process = requirePermission('payroll_runs.view', 'payroll_runs.process');
  const runParams = { params: z.object({ id }) };

  router.get('/payroll/runs', view, validate({ query: z.object({ entityId: id }) }), async (req, res) => {
    sendSuccess(res, { data: await runs.listRuns(req.auth, v(req).query) });
  });
  router.post(
    '/payroll/runs',
    process,
    validate({ body: z.object({ entityId: id, periodMonth: month }).strict() }),
    async (req, res) => {
      const data = await runs.createRun(req.auth, v(req).body, req);
      sendSuccess(res, { status: 201, data, message: `Payroll for ${data.periodMonth} created.` });
    },
  );
  router.get('/payroll/runs/:id', view, validate(runParams), async (req, res) => {
    sendSuccess(res, { data: await runs.getRun(req.auth, v(req).params.id) });
  });
  router.get('/payroll/runs/:id/readiness', view, validate(runParams), async (req, res) => {
    sendSuccess(res, { data: await runs.readiness(req.auth, v(req).params.id) });
  });
  router.post('/payroll/runs/:id/calculate', process, validate(runParams), async (req, res) => {
    const data = await runs.calculateRun(req.auth, v(req).params.id, req);
    sendSuccess(res, {
      data,
      message: `Payroll calculated for ${data.people} ${data.people === 1 ? 'person' : 'people'}.`,
    });
  });
  router.get(
    '/payroll/runs/:id/employees/:employeeId',
    view,
    validate({ params: z.object({ id, employeeId: id }) }),
    async (req, res) => {
      sendSuccess(res, { data: await runs.getRunEmployee(req.auth, v(req).params.id, v(req).params.employeeId) });
    },
  );

  /* ----- Stage 10E: comparison, approve, lock, reopen, register ----- */
  const decide = requirePermission('payroll_runs.view', 'payroll_runs.approve');
  const remark = z.string().trim().max(500, 'Use at most 500 characters.').nullable().optional();
  const reason = z.string({ message: 'Give the reason.' }).trim().min(3, 'Give the reason.').max(500);

  router.get('/payroll/runs/:id/compare', view, validate(runParams), async (req, res) => {
    sendSuccess(res, { data: await approval.compareRun(req.auth, v(req).params.id) });
  });
  router.post(
    '/payroll/runs/:id/approve',
    decide,
    validate({ ...runParams, body: z.object({ rowVersion: z.number().int().min(0), remark }).strict() }),
    async (req, res) => {
      const data = await approval.approveRun(req.auth, v(req).params.id, v(req).body, req);
      sendSuccess(res, { data, message: 'Payroll approved.' });
    },
  );
  router.post(
    '/payroll/runs/:id/lock',
    decide,
    validate({ ...runParams, body: z.object({ remark }).strict() }),
    async (req, res) => {
      const data = await approval.lockRun(req.auth, v(req).params.id, v(req).body, req);
      sendSuccess(res, { data, message: 'Payroll locked.' });
    },
  );
  router.post(
    '/payroll/runs/:id/reopen',
    decide,
    validate({ ...runParams, body: z.object({ reason }).strict() }),
    async (req, res) => {
      const data = await approval.reopenRun(req.auth, v(req).params.id, v(req).body, req);
      sendSuccess(res, { data, message: 'Payroll reopened as a draft. Recalculate and approve it again.' });
    },
  );
  router.get(
    '/payroll/runs/:id/register',
    requirePermission('payroll_runs.view', 'payroll_runs.export'),
    validate({ ...runParams, query: z.object({ format: z.enum(['json', 'xlsx']).default('json') }) }),
    async (req, res) => {
      const data = await approval.register(req.auth, v(req).params.id);
      if (v(req).query.format === 'json') return sendSuccess(res, { data });
      const buffer = await toWorkbook(`Payroll ${data.run.periodMonth}`, data.columns, data.rows);
      res.set({
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Length': String(buffer.length),
        'Content-Disposition': `attachment; filename="payroll-register-${data.entity.code}-${data.run.periodMonth}.xlsx"`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      return res.end(buffer);
    },
  );

  return router;
}
