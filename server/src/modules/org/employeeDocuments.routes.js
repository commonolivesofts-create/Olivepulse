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
import * as docs from './employeeDocuments.service.js';

const id = z.coerce.number().int().positive();
const emptyToUndefined = (v) => (v === '' || v === null ? undefined : v);
const date = z.preprocess(
  emptyToUndefined,
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD.')
    .refine(isValidDate, 'Enter a real date.')
    .optional(),
);
const reason = z.string({ message: 'Give the reason.' }).trim().min(3, 'Give the reason.').max(500);

/** One file per upload, kept in memory (at most 10 MB) until its type is checked, plus a few text fields. */
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_BYTES, files: 1, fields: 10, parts: 11 },
}).single('file');
function receiveFile(req, res, next) {
  upload(req, res, (error) => {
    if (error?.code === 'LIMIT_FILE_SIZE')
      return next(new AppError(413, 'FILE_TOO_LARGE', 'The file is larger than 10 MB.'));
    if (error)
      return next(new AppError(400, 'UPLOAD_INVALID', 'The upload could not be read. Choose one file and try again.'));
    if (!req.file) return next(new AppError(400, 'NO_FILE', 'Choose a file to upload.'));
    req.file.originalname = Buffer.from(req.file.originalname, 'latin1').toString('utf8');
    req.body = { ...(req.body ?? {}) };
    next();
  });
}

/** Stage 11C routes: employee documents (employee_documents.*). */
export function createEmployeeDocumentsRouter() {
  const router = Router();
  const v = (req) => req.validated;
  const anyView = requireAnyPermission('employee_documents.view', 'employee_documents.view_own');
  const docParams = { params: z.object({ id }) };

  router.get(
    '/employee-documents/expiring',
    requirePermission('employee_documents.view'),
    validate({
      query: z.object({ days: z.coerce.number().int().min(0).max(365).optional() }).strict(),
    }),
    async (req, res) => {
      sendSuccess(res, { data: await docs.listExpiring(req.auth, v(req).query) });
    },
  );
  router.get('/employees/:id/documents', anyView, validate(docParams), async (req, res) => {
    sendSuccess(res, { data: await docs.listDocuments(req.auth, v(req).params.id) });
  });
  router.post(
    '/employees/:id/documents',
    anyView,
    receiveFile,
    validate({
      ...docParams,
      body: z
        .object({
          documentTypeId: id,
          title: z.preprocess(emptyToUndefined, z.string().trim().max(150, 'Use at most 150 characters.').optional()),
          issueDate: date,
          expiryDate: date,
          visibility: z.preprocess(emptyToUndefined, z.enum(['HR_ONLY', 'EMPLOYEE']).optional()),
          replacesDocumentId: z.preprocess(emptyToUndefined, id.optional()),
        })
        .strict(),
    }),
    async (req, res) => {
      const data = await docs.uploadDocument(req.auth, v(req).params.id, req.file, v(req).body, req);
      const message = data.reviewStatus === 'PENDING' ? 'Document uploaded. HR will review it.' : 'Document uploaded.';
      sendSuccess(res, { status: 201, data, message });
    },
  );
  router.get('/employee-documents/:id/file', anyView, validate(docParams), async (req, res, next) => {
    const file = await docs.findDocument(req.auth, v(req).params.id);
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
  router.post(
    '/employee-documents/:id/review',
    requirePermission('employee_documents.manage'),
    validate({
      ...docParams,
      body: z
        .object({
          decision: z.enum(['APPROVE', 'REJECT']),
          reason: z.preprocess(emptyToUndefined, reason.optional()),
        })
        .strict(),
    }),
    async (req, res) => {
      const data = await docs.reviewDocument(req.auth, v(req).params.id, v(req).body, req);
      sendSuccess(res, {
        data,
        message: v(req).body.decision === 'APPROVE' ? 'Document approved.' : 'Document rejected.',
      });
    },
  );
  router.delete(
    '/employee-documents/:id',
    anyView,
    validate({ ...docParams, body: z.object({ reason }).strict() }),
    async (req, res) => {
      const data = await docs.removeDocument(req.auth, v(req).params.id, v(req).body, req);
      sendSuccess(res, { data, message: 'Document removed.' });
    },
  );

  return router;
}
