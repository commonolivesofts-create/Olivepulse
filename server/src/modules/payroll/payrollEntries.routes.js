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
import { LOAN_TYPES } from '../../database/models/payroll.js';
import * as entries from './payrollEntries.service.js';

const id = z.coerce.number().int().positive();
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD.')
  .refine(isValidDate, 'Enter a real date.');
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use the format YYYY-MM.');
const amount = z
  .number({ message: 'Enter the amount.' })
  .positive('Enter an amount above 0.')
  .max(9999999999.99, 'The amount is too large.')
  .refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, 'Use at most 2 decimals.');
const text = (label, min = 3) =>
  z
    .string({ message: `Enter ${label}.` })
    .trim()
    .min(min, `Enter ${label}.`)
    .max(500, 'Use at most 500 characters.');
const decision = (values) =>
  z
    .object({ decision: z.enum(values), remark: text('a remark').nullable().optional() })
    .strict()
    .refine((b) => b.decision === 'APPROVE' || b.remark, {
      message: 'Give the reason.',
      path: ['remark'],
    });

function upload(field, label) {
  const handler = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_FILE_BYTES, files: 1, parts: 10 },
  }).single(field);
  return (req, res, next) =>
    handler(req, res, (error) => {
      if (error?.code === 'LIMIT_FILE_SIZE')
        return next(new AppError(413, 'FILE_TOO_LARGE', 'The file is larger than 10 MB.'));
      if (error)
        return next(
          new AppError(400, 'UPLOAD_INVALID', 'The upload could not be read. Choose one file and try again.'),
        );
      if (!req.file) return next(new AppError(400, 'NO_FILE', `Choose ${label}.`));
      req.file.originalname = Buffer.from(req.file.originalname, 'latin1').toString('utf8');
      next();
    });
}

/** Stage 10D routes: manual penalties, adjustments (incl. Excel import) and loans (payroll_entries.*). */
export function createPayrollEntriesRouter() {
  const router = Router();
  const v = (req) => req.validated;
  const view = requirePermission('payroll_entries.view');
  const manage = requirePermission('payroll_entries.view', 'payroll_entries.manage');
  const approve = requirePermission('payroll_entries.view', 'payroll_entries.approve');
  const params = { params: z.object({ id }) };

  /* ----- penalties ----- */
  router.get(
    '/payroll/penalties',
    view,
    validate({
      query: z.object({
        entityId: id,
        status: z.enum(['PROPOSED', 'APPROVED', 'REJECTED', 'REVERSED']).optional(),
        from: date.optional(),
        to: date.optional(),
      }),
    }),
    async (req, res) => {
      sendSuccess(res, { data: await entries.listPenalties(req.auth, v(req).query) });
    },
  );
  router.post(
    '/payroll/penalties',
    manage,
    validate({
      body: z
        .object({
          entityId: id,
          employeeId: id,
          penaltyDate: date,
          category: text('the category', 2).pipe(z.string().max(50, 'Use at most 50 characters.')),
          amount,
          reason: text('the reason'),
          policyBasis: text('the policy it is based on'),
        })
        .strict(),
    }),
    async (req, res) => {
      const data = await entries.proposePenalty(req.auth, v(req).body, req);
      sendSuccess(res, { status: 201, data, message: 'Penalty proposed for approval.' });
    },
  );
  router.post(
    '/payroll/penalties/:id/decision',
    approve,
    validate({ ...params, body: decision(['APPROVE', 'REJECT']) }),
    async (req, res) => {
      const data = await entries.decidePenalty(req.auth, v(req).params.id, v(req).body, req);
      sendSuccess(res, { data, message: data.status === 'APPROVED' ? 'Penalty approved.' : 'Penalty rejected.' });
    },
  );
  router.post(
    '/payroll/penalties/:id/amend',
    manage,
    validate({ ...params, body: z.object({ amount, reason: text('the reason') }).strict() }),
    async (req, res) => {
      const data = await entries.amendPenalty(req.auth, v(req).params.id, v(req).body, req);
      sendSuccess(res, { status: 201, data, message: 'Amendment proposed for approval.' });
    },
  );
  router.post(
    '/payroll/penalties/:id/reverse',
    approve,
    validate({ ...params, body: z.object({ reason: text('the reason') }).strict() }),
    async (req, res) => {
      const data = await entries.reversePenalty(req.auth, v(req).params.id, v(req).body, req);
      sendSuccess(res, { data, message: 'Penalty reversed.' });
    },
  );
  router.post(
    '/payroll/penalties/:id/attachments',
    manage,
    validate(params),
    upload('file', 'a file to attach'),
    async (req, res) => {
      const data = await entries.addPenaltyFile(req.auth, v(req).params.id, req.file, req);
      sendSuccess(res, { status: 201, data, message: 'File attached.' });
    },
  );
  router.get(
    '/payroll/penalties/:id/attachments/:fileId',
    view,
    validate({ params: z.object({ id, fileId: id }) }),
    async (req, res, next) => {
      const file = await entries.findPenaltyFile(req.auth, v(req).params.id, v(req).params.fileId);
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

  /* ----- adjustments ----- */
  router.get(
    '/payroll/adjustments',
    view,
    validate({
      query: z.object({
        entityId: id,
        periodMonth: month.optional(),
        status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED']).optional(),
      }),
    }),
    async (req, res) => {
      sendSuccess(res, { data: await entries.listAdjustments(req.auth, v(req).query) });
    },
  );
  router.post(
    '/payroll/adjustments',
    manage,
    validate({
      body: z
        .object({
          entityId: id,
          employeeId: id,
          periodMonth: month,
          adjustmentTypeId: id,
          amount,
          explanation: z
            .string()
            .trim()
            .max(500, 'Use at most 500 characters.')
            .transform((s) => s || null)
            .nullable()
            .optional(),
        })
        .strict(),
    }),
    async (req, res) => {
      const data = await entries.createAdjustment(req.auth, v(req).body, req);
      sendSuccess(res, { status: 201, data, message: 'Entry saved; it is charged once approved.' });
    },
  );
  router.post(
    '/payroll/adjustments/decision',
    approve,
    validate({
      body: z.object({ ids: z.array(id).min(1).max(2000), decision: z.enum(['APPROVE', 'REJECT']) }).strict(),
    }),
    async (req, res) => {
      const data = await entries.decideAdjustments(req.auth, v(req).body, req);
      sendSuccess(res, {
        data,
        message: `${data.count} ${data.count === 1 ? 'entry' : 'entries'} ${data.status.toLowerCase()}.`,
      });
    },
  );
  router.post(
    '/payroll/adjustments/:id/cancel',
    manage,
    validate({ ...params, body: z.object({ reason: text('the reason') }).strict() }),
    async (req, res) => {
      const data = await entries.cancelAdjustment(req.auth, v(req).params.id, v(req).body, req);
      sendSuccess(res, { data, message: 'Entry cancelled.' });
    },
  );
  router.post('/payroll/adjustments/import', manage, upload('file', 'an Excel file'), async (req, res, next) => {
    const parsed = z
      .object({ entityId: id, adjustmentTypeId: id, periodMonth: month })
      .strict()
      .safeParse(req.body ?? {});
    if (!parsed.success) {
      return next(
        new AppError(
          400,
          'VALIDATION_ERROR',
          'Some fields are not valid.',
          parsed.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
        ),
      );
    }
    const data = await entries.importAdjustments(req.auth, { ...parsed.data, file: req.file }, req);
    return sendSuccess(res, {
      status: data.saved ? 201 : 200,
      data,
      message: data.saved
        ? `${data.saved} entries imported; they are charged once approved.`
        : 'Nothing was imported: fix the rows listed and upload the file again.',
    });
  });

  /* ----- loans ----- */
  router.get(
    '/payroll/loans',
    view,
    validate({
      query: z.object({ entityId: id, status: z.enum(['PENDING', 'ACTIVE', 'CLOSED', 'CANCELLED']).optional() }),
    }),
    async (req, res) => {
      sendSuccess(res, { data: await entries.listLoans(req.auth, v(req).query) });
    },
  );
  router.post(
    '/payroll/loans',
    manage,
    validate({
      body: z
        .object({
          entityId: id,
          employeeId: id,
          loanType: z.enum(LOAN_TYPES),
          principal: amount,
          instalment: amount,
          startMonth: month,
          reason: text('the reason'),
        })
        .strict(),
    }),
    async (req, res) => {
      const data = await entries.createLoan(req.auth, v(req).body, req);
      sendSuccess(res, { status: 201, data, message: 'Loan saved; instalments start once approved.' });
    },
  );
  router.post(
    '/payroll/loans/:id/decision',
    approve,
    validate({ ...params, body: decision(['APPROVE', 'REJECT', 'CANCEL']) }),
    async (req, res) => {
      const data = await entries.decideLoan(req.auth, v(req).params.id, v(req).body, req);
      sendSuccess(res, { data, message: data.status === 'ACTIVE' ? 'Loan approved.' : 'Loan cancelled.' });
    },
  );

  return router;
}
