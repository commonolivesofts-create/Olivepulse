import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { requireAnyPermission, requirePermission } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import { openFile } from '../../services/attachments/storage.js';
import { AppError } from '../../utils/AppError.js';
import { sendSuccess } from '../../utils/response.js';
import { isValidDate } from '../../utils/workTime.js';
import { PAYMENT_STATUSES } from '../../database/models/payroll.js';
import * as payslips from './payslips.service.js';

const id = z.coerce.number().int().positive();
const params = { params: z.object({ id }) };
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD.')
  .refine(isValidDate, 'Enter a real date.');

const logoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 1024 * 1024, files: 1, fields: 0, parts: 1 },
}).single('file');
function receiveLogo(req, res, next) {
  logoUpload(req, res, (error) => {
    if (error?.code === 'LIMIT_FILE_SIZE')
      return next(new AppError(413, 'FILE_TOO_LARGE', 'The logo is larger than 1 MB.'));
    if (error) return next(new AppError(400, 'UPLOAD_INVALID', 'The upload could not be read. Choose one picture.'));
    if (!req.file) return next(new AppError(400, 'NO_FILE', 'Choose a picture.'));
    req.file.originalname = Buffer.from(req.file.originalname, 'latin1').toString('utf8');
    next();
  });
}

function sendStored(res, next, { storageKey, name }, type, disposition = 'attachment') {
  res.set({
    'Content-Type': type,
    'Content-Disposition': `${disposition}; filename="${name}"`,
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; sandbox",
  });
  const stream = openFile(storageKey);
  stream.on('error', (error) =>
    res.headersSent ? res.destroy(error) : next(new AppError(404, 'NOT_FOUND', 'File not found.')),
  );
  stream.pipe(res);
}

/** Stage 10F routes: entity logo, payslips, payment status and the employee's own payroll. */
export function createPayslipsRouter() {
  const router = Router();
  const v = (req) => req.validated;
  const publish = requirePermission('payroll_runs.view', 'payslips.publish');
  const own = requirePermission('payslips.view_own');

  /* ----- entity logo ----- */
  router.put(
    '/entities/:id/logo',
    requirePermission('entities.manage'),
    validate(params),
    receiveLogo,
    async (req, res) => {
      sendSuccess(res, {
        data: await payslips.setEntityLogo(req.auth, v(req).params.id, req.file, req),
        message: 'Logo saved.',
      });
    },
  );
  router.get(
    '/entities/:id/logo',
    requireAnyPermission('entities.view', 'payslips.publish'),
    validate(params),
    async (req, res, next) => {
      const { storageKey, mimeType } = await payslips.entityLogo(req.auth, v(req).params.id);
      sendStored(res, next, { storageKey, name: 'logo' }, mimeType, 'inline');
    },
  );

  /* ----- payslips (HR) ----- */
  router.get(
    '/payroll/runs/:id/payslips',
    requirePermission('payroll_runs.view'),
    validate(params),
    async (req, res) => {
      sendSuccess(res, { data: await payslips.runPayslips(req.auth, v(req).params.id) });
    },
  );
  router.post(
    '/payroll/runs/:id/payslips/publish',
    publish,
    validate({ ...params, body: z.object({ employeeIds: z.array(id).max(5000).optional() }).strict() }),
    async (req, res) => {
      const data = await payslips.publishPayslips(req.auth, v(req).params.id, v(req).body, req);
      const extra = [
        data.already && `${data.already} already published`,
        data.skippedHold && `${data.skippedHold} on hold left out`,
      ].filter(Boolean);
      sendSuccess(res, {
        data,
        message: `${data.published} payslip${data.published === 1 ? '' : 's'} published${extra.length ? ` (${extra.join(', ')})` : ''}.`,
      });
    },
  );
  router.post(
    '/payroll/payslips/:id/withdraw',
    publish,
    validate({
      ...params,
      body: z
        .object({ reason: z.string({ message: 'Give the reason.' }).trim().min(3, 'Give the reason.').max(500) })
        .strict(),
    }),
    async (req, res) => {
      const data = await payslips.withdrawPayslip(req.auth, v(req).params.id, v(req).body, req);
      sendSuccess(res, { data, message: 'Payslip withdrawn. Publish again to issue a new version.' });
    },
  );
  router.get(
    '/payroll/payslips/:id/file',
    requirePermission('payroll_runs.view'),
    validate(params),
    async (req, res, next) => {
      sendStored(res, next, await payslips.adminPayslipFile(req.auth, v(req).params.id), 'application/pdf');
    },
  );

  /* ----- payment status ----- */
  router.put(
    '/payroll/runs/:id/payments',
    requirePermission('payroll_runs.view', 'payroll_payments.manage'),
    validate({
      ...params,
      body: z
        .object({
          employeeIds: z.array(id).min(1).max(5000),
          status: z.enum(PAYMENT_STATUSES),
          paidOn: date.nullable().optional(),
          paidAmount: z.number().min(0).max(9999999999.99).nullable().optional(),
          reference: z.string().trim().max(100, 'Use at most 100 characters.').nullable().optional(),
          remarks: z.string().trim().max(500, 'Use at most 500 characters.').nullable().optional(),
        })
        .strict(),
    }),
    async (req, res) => {
      const data = await payslips.setPayments(req.auth, v(req).params.id, v(req).body, req);
      sendSuccess(res, {
        data,
        message: `Payment status saved for ${data.count} ${data.count === 1 ? 'person' : 'people'}.`,
      });
    },
  );

  /* ----- my payroll (employee self-service) ----- */
  router.get('/me/payroll', own, async (req, res) => {
    sendSuccess(res, { data: await payslips.myPayroll(req.auth) });
  });
  router.get('/me/payroll/:id', own, validate(params), async (req, res) => {
    sendSuccess(res, { data: await payslips.myPayrollMonth(req.auth, v(req).params.id) });
  });
  router.get('/me/payslips/:id/file', own, validate(params), async (req, res, next) => {
    sendStored(res, next, await payslips.myPayslipFile(req.auth, v(req).params.id), 'application/pdf');
  });

  return router;
}
