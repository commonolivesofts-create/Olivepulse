import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { requireAnyPermission, requirePermission } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import { AppError } from '../../utils/AppError.js';
import { sendSuccess } from '../../utils/response.js';
import { INLINE_TYPES, MAX_FILE_BYTES } from '../../services/attachments/fileTypes.js';
import { openFile } from '../../services/attachments/storage.js';
import * as service from './attachments.service.js';

const id = z.coerce.number().int().positive();
const date = z.union([z.literal('today'), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD.')]);
const reason = z
  .string()
  .trim()
  .max(500, 'Use at most 500 characters.')
  .optional()
  .transform((value) => value || undefined);
const taskParams = { params: z.object({ id }) };
// ?copies=all: the same file also on every other copy of the task the caller may add files to (D-118).
const taskUploadSchema = { params: z.object({ id }), query: z.object({ copies: z.enum(['all']).optional() }) };
const taskFileParams = { params: z.object({ id, fileId: id }) };
const removeTaskSchema = { params: z.object({ id, fileId: id }), body: z.object({ reason }).strict().default({}) };
const reportDayParams = { params: z.object({ date }) };
const reportFileParams = { params: z.object({ id, fileId: id }) };
const removeReportSchema = { params: z.object({ id, fileId: id }), body: z.object({ reason }).strict().default({}) };

/** One file per request, kept in memory (at most 10 MB) until its type is checked (D-104, D-105). */
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_BYTES, files: 1, fields: 0, parts: 1 },
}).single('file');

function receiveFile(req, res, next) {
  upload(req, res, (error) => {
    if (!error) {
      if (!req.file) return next(new AppError(400, 'NO_FILE', 'Choose a file to attach.'));
      // Browsers send the name as Latin-1 bytes; read it back as the UTF-8 it really is.
      req.file.originalname = Buffer.from(req.file.originalname, 'latin1').toString('utf8');
      return next();
    }
    if (error.code === 'LIMIT_FILE_SIZE') {
      return next(new AppError(413, 'FILE_TOO_LARGE', 'The file is larger than 10 MB.'));
    }
    return next(new AppError(400, 'UPLOAD_INVALID', 'The upload could not be read. Choose one file and try again.'));
  });
}

/** "attachment" or "inline" with the name in plain ASCII and in UTF-8 (RFC 6266), never breaking the header. */
function contentDisposition(type, name) {
  const ascii = name.replace(/[^\x20-\x7e]|["\\]/g, '_');
  return `${type}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

/**
 * Sends a stored file (D-108): our own content type (never the browser's guess), pictures shown in a locked-down
 * sandbox, everything else — PDFs included, which browsers cannot show inside such a sandbox — downloaded; never
 * cached by shared caches.
 */
function sendStoredFile(res, next, file) {
  const inline = INLINE_TYPES.has(file.mimeType);
  res.set({
    'Content-Type': file.mimeType,
    'Content-Length': String(file.byteSize),
    'Content-Disposition': contentDisposition(inline ? 'inline' : 'attachment', file.originalName),
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
    'Cross-Origin-Resource-Policy': 'same-origin',
  });
  const stream = openFile(file.storageKey);
  stream.on('error', (error) => {
    if (res.headersSent) return res.destroy(error);
    res.removeHeader('Content-Disposition');
    res.removeHeader('Content-Length');
    return next(new AppError(410, 'FILE_MISSING', 'This file is no longer available. Ask an Admin to restore it.'));
  });
  stream.pipe(res);
}

/** Attachment routes for tasks and daily reports (D-103 … D-110). Permissions here; who and when in the service. */
export function createAttachmentsRouter({ uploadLimiter }) {
  const router = Router();
  const v = (req) => req.validated;

  // ---------- Tasks ----------
  router.get('/tasks/:id/attachments', requirePermission('tasks.view'), validate(taskParams), async (req, res) => {
    const { items, can } = await service.listTaskFiles(req.auth, v(req).params.id);
    sendSuccess(res, { data: items, meta: { can } });
  });

  router.post(
    '/tasks/:id/attachments',
    requirePermission('tasks.attach'),
    uploadLimiter,
    receiveFile,
    validate(taskUploadSchema),
    async (req, res) => {
      const { params, query } = v(req);
      const data = await service.addTaskFile(req.auth, params.id, req.file, req, { toCopies: query.copies === 'all' });
      const copies =
        data.copiedTo > 0 ? ` (also to ${data.copiedTo} other ${data.copiedTo === 1 ? 'copy' : 'copies'})` : '';
      sendSuccess(res, { status: 201, data, message: `${data.name} attached${copies}.` });
    },
  );

  router.get(
    '/tasks/:id/attachments/:fileId/download',
    requirePermission('tasks.view'),
    validate(taskFileParams),
    async (req, res, next) => {
      const { params } = v(req);
      sendStoredFile(res, next, await service.taskFileForDownload(req.auth, params.id, params.fileId));
    },
  );

  router.delete(
    '/tasks/:id/attachments/:fileId',
    requirePermission('tasks.view'),
    validate(removeTaskSchema),
    async (req, res) => {
      const { params, body } = v(req);
      await service.removeTaskFile(req.auth, params.id, params.fileId, body, req);
      sendSuccess(res, { data: null, message: 'File removed.' });
    },
  );

  // ---------- Daily reports ----------
  router.post(
    '/daily-reports/days/:date/attachments',
    requirePermission('daily_reports.submit_own', 'daily_reports.attach'),
    uploadLimiter,
    receiveFile,
    validate(reportDayParams),
    async (req, res) => {
      const data = await service.addReportFile(req.auth, v(req).params.date, req.file, req);
      sendSuccess(res, { status: 201, data, message: 'File attached.' });
    },
  );

  // Like reading the report itself: your own with submit_own, others' with daily_reports.view (D-54).
  router.get(
    '/daily-reports/:id/attachments/:fileId/download',
    requireAnyPermission('daily_reports.submit_own', 'daily_reports.view'),
    validate(reportFileParams),
    async (req, res, next) => {
      const { params } = v(req);
      sendStoredFile(res, next, await service.reportFileForDownload(req.auth, params.id, params.fileId));
    },
  );

  router.delete(
    '/daily-reports/:id/attachments/:fileId',
    requireAnyPermission('daily_reports.attach', 'daily_reports.correct'),
    validate(removeReportSchema),
    async (req, res) => {
      const { params, body } = v(req);
      await service.removeReportFile(req.auth, params.id, params.fileId, body, req);
      sendSuccess(res, { data: null, message: 'File removed.' });
    },
  );

  return router;
}
