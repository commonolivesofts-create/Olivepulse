import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { requirePermission } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import { AppError } from '../../utils/AppError.js';
import { sendSuccess } from '../../utils/response.js';
import * as imports from './attendanceImport.service.js';

const MAX_BYTES = 2 * 1024 * 1024;
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const id = z.coerce.number().int().positive();
const idParams = { params: z.object({ id }) };
const entityQuery = { query: z.object({ entityId: id }) };
const uploadSchema = {
  query: z.object({
    entityId: id,
    reason: z
      .string({ message: 'Give the reason for the import.' })
      .trim()
      .min(3, 'Give the reason for the import.')
      .max(500, 'Use at most 500 characters.'),
  }),
};
const decideSchema = {
  params: z.object({ id }),
  body: z
    .object({
      decision: z.enum(['APPROVE', 'REJECT'], { message: 'Choose approve or reject.' }),
      remark: z.string().trim().max(500, 'Use at most 500 characters.').optional(),
    })
    .strict()
    .refine((b) => b.decision === 'APPROVE' || (b.remark ?? '').length >= 3, {
      message: 'Say why the file is rejected.',
      path: ['remark'],
    }),
};

/** One .xlsx file per request, kept in memory (at most 2 MB); the entity and reason travel in the query string. */
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: 1, fields: 0, parts: 1 },
}).single('file');

function receiveFile(req, res, next) {
  upload(req, res, (error) => {
    if (error?.code === 'LIMIT_FILE_SIZE')
      return next(new AppError(413, 'FILE_TOO_LARGE', 'The file is larger than 2 MB.'));
    if (error)
      return next(new AppError(400, 'UPLOAD_INVALID', 'The upload could not be read. Choose one file and try again.'));
    if (!req.file) return next(new AppError(400, 'NO_FILE', 'Choose the Excel file to upload.'));
    req.file.originalname = Buffer.from(req.file.originalname, 'latin1').toString('utf8');
    if (!/\.xlsx$/i.test(req.file.originalname)) {
      return next(new AppError(400, 'FILE_INVALID', 'Upload an Excel file (.xlsx), e.g. the downloaded template.'));
    }
    next();
  });
}

function sendWorkbook(res, { buffer, name }) {
  res.set({
    'Content-Type': XLSX,
    'Content-Length': String(buffer.length),
    'Content-Disposition': `attachment; filename="${name.replace(/[^\w.-]/g, '_')}"`,
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(buffer);
}

/** Stage 7E routes: Excel attendance import. */
export function createAttendanceImportRouter() {
  const router = Router();
  const v = (req) => req.validated;
  const manage = requirePermission('attendance_imports.manage');

  router.get('/attendance-imports/template', manage, validate(entityQuery), async (req, res) => {
    sendWorkbook(res, await imports.buildTemplate(req.auth, v(req).query));
  });
  router.get('/attendance-imports', manage, validate(entityQuery), async (req, res) => {
    sendSuccess(res, { data: await imports.listBatches(req.auth, v(req).query) });
  });
  // The query (entity, reason) is checked before the file is read.
  router.post('/attendance-imports', manage, validate(uploadSchema), receiveFile, async (req, res) => {
    const { entityId, reason } = v(req).query;
    const data = await imports.uploadBatch(req.auth, { entityId, uploadReason: reason, file: req.file }, req);
    sendSuccess(res, { status: 201, data, message: `${data.totals.valid} of ${data.totals.total} rows are ready.` });
  });
  router.get('/attendance-imports/:id', manage, validate(idParams), async (req, res) => {
    sendSuccess(res, { data: await imports.getBatch(req.auth, v(req).params.id) });
  });
  router.get('/attendance-imports/:id/problems', manage, validate(idParams), async (req, res) => {
    sendWorkbook(res, await imports.buildErrorReport(req.auth, v(req).params.id));
  });
  router.post('/attendance-imports/:id/submit', manage, validate(idParams), async (req, res) => {
    const data = await imports.submitBatch(req.auth, v(req).params.id, req);
    sendSuccess(res, { data, message: 'Submitted for approval.' });
  });
  router.post(
    '/attendance-imports/:id/decide',
    requirePermission('attendance_imports.manage', 'attendance_imports.approve'),
    validate(decideSchema),
    async (req, res) => {
      const data = await imports.decideBatch(req.auth, v(req).params.id, v(req).body, req);
      const applied = data.rows.filter((r) => r.result === 'APPLIED').length;
      sendSuccess(res, {
        data,
        message: v(req).body.decision === 'APPROVE' ? `Approved: ${applied} day(s) applied.` : 'Rejected.',
      });
    },
  );

  return router;
}
