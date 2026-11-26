import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { requireAnyPermission, requirePermission } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import { MAX_FILE_BYTES } from '../../services/attachments/fileTypes.js';
import { openFile } from '../../services/attachments/storage.js';
import { AppError } from '../../utils/AppError.js';
import { sendSuccess } from '../../utils/response.js';
import { isValidDate } from '../../utils/workTime.js';
import * as requests from './hrRequests.service.js';
import { overtimeReport } from './requestApply.service.js';

const id = z.coerce.number().int().positive();
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD.')
  .refine(isValidDate, 'Enter a real date.');
const idParams = { params: z.object({ id }) };
const fileParams = { params: z.object({ id, fileId: id }) };
const statuses = z.enum(['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED']);

/** One file per upload, kept in memory (at most 10 MB) until its type is checked. */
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

/** Stage 12B routes: the request centre (hr_requests.*). */
export function createHrRequestsRouter() {
  const router = Router();
  const v = (req) => req.validated;
  const submit = requirePermission('hr_requests.submit_own');
  const anyRequests = requireAnyPermission('hr_requests.submit_own', 'hr_requests.approve', 'hr_requests.view_all');

  router.get(
    '/my-requests',
    submit,
    validate({ query: z.object({ status: statuses.optional() }).strict() }),
    async (req, res) => {
      sendSuccess(res, { data: await requests.listMine(req.auth, v(req).query) });
    },
  );
  router.get(
    '/my-approvals',
    requireAnyPermission('hr_requests.approve', 'leave_requests.approve', 'leave_requests.approve_all'),
    validate({
      query: z
        .object({
          entityId: id.optional(),
          kind: z.enum(['REGULARIZATION', 'SHIFT_CHANGE', 'OVERTIME', 'COMP_OFF', 'GENERAL', 'LEAVE']).optional(),
        })
        .strict(),
    }),
    async (req, res) => {
      sendSuccess(res, { data: await requests.listApprovals(req.auth, v(req).query) });
    },
  );
  router.get(
    '/hr-requests',
    requirePermission('hr_requests.view_all'),
    validate({
      query: z
        .object({
          status: statuses.optional(),
          entityId: id.optional(),
          requestTypeId: id.optional(),
          from: date.optional(),
          to: date.optional(),
        })
        .strict(),
    }),
    async (req, res) => {
      sendSuccess(res, { data: await requests.listAll(req.auth, v(req).query) });
    },
  );
  router.post(
    '/hr-requests',
    submit,
    validate({
      body: z
        .object({
          requestTypeId: id,
          entityId: id,
          fromDate: date,
          toDate: date.optional(),
          details: z.record(z.string(), z.unknown()).optional(),
          reason: z.string({ message: 'Give the reason.' }).trim().min(3, 'Give the reason.').max(1000),
        })
        .strict(),
    }),
    async (req, res) => {
      const data = await requests.submitRequest(req.auth, v(req).body, req);
      sendSuccess(res, { status: 201, data, message: `Request ${data.requestNo} sent for approval.` });
    },
  );
  router.get(
    '/hr-requests/form-options',
    submit,
    validate({ query: z.object({ entityId: id }).strict() }),
    async (req, res) => {
      sendSuccess(res, { data: await requests.formOptions(req.auth, v(req).query) });
    },
  );
  router.get(
    '/hr-requests/overtime',
    requirePermission('hr_requests.view_all'),
    validate({
      query: z.object({ entityId: id, month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use YYYY-MM.') }).strict(),
    }),
    async (req, res) => {
      sendSuccess(res, { data: await overtimeReport(req.auth, v(req).query) });
    },
  );
  router.get('/hr-requests/:id', anyRequests, validate(idParams), async (req, res) => {
    sendSuccess(res, { data: await requests.getRequest(req.auth, v(req).params.id) });
  });
  router.post(
    '/hr-requests/:id/decide',
    requirePermission('hr_requests.approve'),
    validate({
      ...idParams,
      body: z
        .object({
          decision: z.enum(['APPROVE', 'REJECT']),
          remark: z
            .string()
            .trim()
            .max(1000)
            .transform((s) => s || undefined)
            .optional(),
        })
        .strict(),
    }),
    async (req, res) => {
      const data = await requests.decideRequest(req.auth, v(req).params.id, v(req).body, req);
      sendSuccess(res, { data, message: v(req).body.decision === 'APPROVE' ? 'Approved.' : 'Rejected.' });
    },
  );
  router.post(
    '/hr-requests/bulk-decide',
    requireAnyPermission('hr_requests.approve', 'leave_requests.approve', 'leave_requests.approve_all'),
    validate({
      body: z
        .object({
          items: z
            .array(z.object({ source: z.enum(['HR', 'LEAVE']), id }).strict())
            .min(1, 'Choose at least one request.')
            .max(100, 'At most 100 requests at once.'),
          decision: z.enum(['APPROVE', 'REJECT']),
          remark: z
            .string()
            .trim()
            .max(1000)
            .transform((s) => s || undefined)
            .optional(),
        })
        .strict()
        .refine((b) => b.decision === 'APPROVE' || (b.remark ?? '').length >= 3, {
          message: 'Give the reason for rejecting.',
          path: ['remark'],
        }),
    }),
    async (req, res) => {
      const data = await requests.bulkDecide(req.auth, v(req).body, req);
      sendSuccess(res, { data, message: `${data.done} decided${data.failed ? `, ${data.failed} not` : ''}.` });
    },
  );
  router.post(
    '/hr-requests/:id/apply',
    requirePermission('request_setup.manage'),
    validate(idParams),
    async (req, res) => {
      const data = await requests.reapplyRequest(req.auth, v(req).params.id, req);
      sendSuccess(res, { data, message: data.applyMessage });
    },
  );
  router.post(
    '/hr-requests/:id/cancel',
    submit,
    validate({
      ...idParams,
      body: z.object({ reason: z.string().trim().min(3, 'Give the reason.').max(1000) }).strict(),
    }),
    async (req, res) => {
      const data = await requests.cancelRequest(req.auth, v(req).params.id, v(req).body, req);
      sendSuccess(res, { data, message: 'Request cancelled.' });
    },
  );

  router.post('/hr-requests/:id/attachments', submit, validate(idParams), receiveFile, async (req, res) => {
    const data = await requests.addAttachment(req.auth, v(req).params.id, req.file, req);
    sendSuccess(res, { status: 201, data, message: 'File attached.' });
  });
  router.get('/hr-requests/:id/attachments/:fileId', anyRequests, validate(fileParams), async (req, res, next) => {
    const file = await requests.findAttachment(req.auth, v(req).params.id, v(req).params.fileId);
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
  });
  router.delete('/hr-requests/:id/attachments/:fileId', submit, validate(fileParams), async (req, res) => {
    const data = await requests.removeAttachment(req.auth, v(req).params.id, v(req).params.fileId, req);
    sendSuccess(res, { data, message: 'File removed.' });
  });

  return router;
}
