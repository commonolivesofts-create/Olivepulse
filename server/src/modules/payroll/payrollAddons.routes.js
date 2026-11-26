import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { requirePermission } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import { MAX_FILE_BYTES } from '../../services/attachments/fileTypes.js';
import { openFile } from '../../services/attachments/storage.js';
import { AppError } from '../../utils/AppError.js';
import { sendSuccess } from '../../utils/response.js';
import { isValidDate } from '../../utils/workTime.js';
import { QUERY_STATUSES, QUERY_TYPES } from '../../database/models/payroll.js';
import * as addons from './payrollAddons.service.js';

const id = z.coerce.number().int().positive();
const params = { params: z.object({ id }) };
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD.')
  .refine(isValidDate, 'Enter a real date.');
const money = z
  .number()
  .min(0, 'Cannot be negative.')
  .max(9999999999.99)
  .refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, 'Use at most 2 decimals.');
const text = (max, label) =>
  z
    .string({ message: `Enter ${label}.` })
    .trim()
    .min(3, `Enter ${label}.`)
    .max(max, `Use at most ${max} characters.`);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_BYTES, files: 1, fields: 0, parts: 1 },
}).single('file');
function receiveFile(req, res, next) {
  upload(req, res, (error) => {
    if (error?.code === 'LIMIT_FILE_SIZE')
      return next(new AppError(413, 'FILE_TOO_LARGE', 'The file is larger than 10 MB.'));
    if (error)
      return next(new AppError(400, 'UPLOAD_INVALID', 'The upload could not be read. Choose one file and try again.'));
    if (!req.file) return next(new AppError(400, 'NO_FILE', 'Choose a file to attach.'));
    req.file.originalname = Buffer.from(req.file.originalname, 'latin1').toString('utf8');
    next();
  });
}
const settlementFields = {
  exitDate: date,
  reason: text(500, 'the reason for leaving'),
  encash: z
    .array(
      z
        .object({
          leaveTypeId: id,
          days: z
            .number()
            .min(0)
            .max(999)
            .refine((n) => Number.isInteger(n * 2), 'Use whole or half days.'),
        })
        .strict(),
    )
    .max(20)
    .optional(),
  otherEarnings: money.optional(),
  otherDeductions: money.optional(),
  otherNote: z.string().trim().max(500).nullable().optional(),
};

/** Stage 10G routes: payroll queries, bank export, reconciliation, full and final settlement. */
export function createPayrollAddonsRouter() {
  const router = Router();
  const v = (req) => req.validated;
  const respond = requirePermission('payroll_queries.respond');
  const settlements = requirePermission('final_settlements.view');
  const manageSettlements = requirePermission('final_settlements.view', 'final_settlements.manage');

  /* ----- payroll queries ----- */
  router.get('/me/payroll-queries', requirePermission('payroll_queries.raise_own'), async (req, res) => {
    sendSuccess(res, { data: await addons.myQueries(req.auth) });
  });
  router.post(
    '/me/payroll-queries',
    requirePermission('payroll_queries.raise_own', 'payslips.view_own'),
    validate({
      body: z
        .object({
          payrollEmployeeId: id,
          payrollLineId: id.nullable().optional(),
          issueType: z.enum(QUERY_TYPES),
          description: text(2000, 'your question'),
        })
        .strict(),
    }),
    async (req, res) => {
      const data = await addons.raiseQuery(req.auth, v(req).body, req);
      sendSuccess(res, { status: 201, data, message: 'Your question was sent to payroll.' });
    },
  );
  router.get(
    '/payroll/queries',
    respond,
    validate({ query: z.object({ entityId: id, status: z.enum(QUERY_STATUSES).optional() }) }),
    async (req, res) => {
      sendSuccess(res, { data: await addons.listQueries(req.auth, v(req).query) });
    },
  );
  router.post(
    '/payroll/queries/:id/respond',
    respond,
    validate({
      ...params,
      body: z
        .object({
          status: z.enum(['IN_REVIEW', 'RESOLVED', 'REJECTED']),
          response: z.string().trim().max(2000).nullable().optional(),
          adjustmentId: id.nullable().optional(),
        })
        .strict(),
    }),
    async (req, res) => {
      const data = await addons.respondQuery(req.auth, v(req).params.id, v(req).body, req);
      sendSuccess(res, { data, message: 'Answer saved.' });
    },
  );
  router.post(
    '/payroll/queries/:id/attachments',
    requirePermission('payroll_queries.raise_own'),
    validate(params),
    receiveFile,
    async (req, res) => {
      const data = await addons.addQueryFile(req.auth, v(req).params.id, req.file, req);
      sendSuccess(res, { status: 201, data, message: 'File attached.' });
    },
  );
  router.get(
    '/payroll/queries/:id/attachments/:fileId',
    requirePermission('payroll_queries.raise_own'),
    validate({ params: z.object({ id, fileId: id }) }),
    async (req, res, next) => {
      const file = await addons.findQueryFile(req.auth, v(req).params.id, v(req).params.fileId);
      const ascii = file.originalName.replace(/[^\x20-\x7e]|["\\]/g, '_');
      res.set({
        'Content-Type': file.mimeType,
        'Content-Length': String(file.byteSize),
        'Content-Disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(file.originalName)}`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
      });
      const stream = openFile(file.storageKey);
      stream.on('error', (error) =>
        res.headersSent ? res.destroy(error) : next(new AppError(404, 'NOT_FOUND', 'File not found.')),
      );
      stream.pipe(res);
    },
  );

  /* ----- bank export ----- */
  const bank = requirePermission('payroll_runs.view', 'payroll_payments.export_bank');
  router.get('/payroll/runs/:id/bank-exports', bank, validate(params), async (req, res) => {
    sendSuccess(res, { data: await addons.listBankExports(req.auth, v(req).params.id) });
  });
  router.post(
    '/payroll/runs/:id/bank-exports',
    bank,
    validate({ ...params, body: z.object({ format: z.enum(['XLSX', 'CSV']) }).strict() }),
    async (req, res) => {
      const data = await addons.createBankExport(req.auth, v(req).params.id, v(req).body, req);
      sendSuccess(res, { status: 201, data, message: `Bank file ready for ${data.employeeCount} people.` });
    },
  );
  router.get('/payroll/bank-exports/:id/file', bank, validate(params), async (req, res) => {
    const file = await addons.bankExportFile(req.auth, v(req).params.id, req);
    res.set({
      'Content-Type': file.contentType,
      'Content-Length': String(file.buffer.length),
      'Content-Disposition': `attachment; filename="${file.name}"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(file.buffer);
  });
  router.post('/payroll/bank-exports/:id/cancel', bank, validate(params), async (req, res) => {
    sendSuccess(res, {
      data: await addons.cancelBankExport(req.auth, v(req).params.id, req),
      message: 'Export cancelled.',
    });
  });

  /* ----- reconciliation ----- */
  router.get(
    '/payroll/runs/:id/reconciliation',
    requirePermission('payroll_runs.view'),
    validate(params),
    async (req, res) => {
      sendSuccess(res, { data: await addons.reconciliation(req.auth, v(req).params.id) });
    },
  );

  /* ----- full and final settlement ----- */
  router.get('/payroll/settlements', settlements, validate({ query: z.object({ entityId: id }) }), async (req, res) => {
    sendSuccess(res, { data: await addons.listSettlements(req.auth, v(req).query) });
  });
  router.get(
    '/payroll/settlements/balances',
    settlements,
    validate({ query: z.object({ entityId: id, employeeId: id, exitDate: date }) }),
    async (req, res) => {
      sendSuccess(res, { data: await addons.settlementBalances(req.auth, v(req).query) });
    },
  );
  router.post(
    '/payroll/settlements',
    manageSettlements,
    validate({ body: z.object({ entityId: id, employeeId: id, ...settlementFields }).strict() }),
    async (req, res) => {
      const data = await addons.createSettlement(req.auth, v(req).body, req);
      sendSuccess(res, { status: 201, data, message: 'Settlement worked out as a draft.' });
    },
  );
  router.put(
    '/payroll/settlements/:id',
    manageSettlements,
    validate({ ...params, body: z.object(settlementFields).partial().strict() }),
    async (req, res) => {
      const data = await addons.recalculateSettlement(req.auth, v(req).params.id, v(req).body, req);
      sendSuccess(res, { data, message: 'Settlement worked out again.' });
    },
  );
  router.post(
    '/payroll/settlements/:id/decision',
    requirePermission('final_settlements.view', 'final_settlements.approve'),
    validate({
      ...params,
      body: z
        .object({
          decision: z.enum(['APPROVE', 'PAID', 'CANCEL']),
          paidOn: date.nullable().optional(),
          remark: z.string().trim().max(500).nullable().optional(),
        })
        .strict()
        .refine((b) => b.decision !== 'PAID' || b.paidOn, { message: 'Enter the payment date.', path: ['paidOn'] })
        .refine((b) => b.decision !== 'CANCEL' || (b.remark && b.remark.length >= 3), {
          message: 'Give the reason.',
          path: ['remark'],
        }),
    }),
    async (req, res) => {
      const data = await addons.decideSettlement(req.auth, v(req).params.id, v(req).body, req);
      const words = { APPROVED: 'approved', PAID: 'marked as paid', CANCELLED: 'cancelled' };
      sendSuccess(res, { data, message: `Settlement ${words[data.status]}.` });
    },
  );

  return router;
}
