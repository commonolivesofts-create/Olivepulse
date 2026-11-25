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
import * as requests from './leaveRequests.service.js';
import * as reports from './leaveReports.service.js';
import { toWorkbook } from '../hrms/attendanceReports.service.js';

const id = z.coerce.number().int().positive();
const idParams = { params: z.object({ id }) };
const fileParams = { params: z.object({ id, fileId: id }) };
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD.')
  .refine(isValidDate, 'Enter a real date.');
const applyFields = {
  entityId: id,
  leaveTypeId: id,
  fromDate: date,
  toDate: date,
  fromPart: z.enum(['FULL', 'SECOND_HALF']).default('FULL'),
  toPart: z.enum(['FULL', 'FIRST_HALF']).default('FULL'),
};
const applySchema = {
  body: z
    .object({
      ...applyFields,
      reason: z.string().trim().min(3, 'Give the reason for the leave.').max(1000, 'Use at most 1000 characters.'),
    })
    .strict(),
};
const previewSchema = { body: z.object(applyFields).strict() };
const decideSchema = {
  params: z.object({ id }),
  body: z
    .object({
      decision: z.enum(['APPROVE', 'REJECT'], { message: 'Choose approve or reject.' }),
      remark: z.string().trim().max(500, 'Use at most 500 characters.').optional(),
    })
    .strict()
    .refine((b) => b.decision === 'APPROVE' || (b.remark ?? '').length >= 3, {
      message: 'Say why the leave is rejected.',
      path: ['remark'],
    }),
};
const cancelSchema = {
  params: z.object({ id }),
  body: z
    .object({
      reason: z.string().trim().min(3, 'Give the reason for cancelling.').max(500, 'Use at most 500 characters.'),
    })
    .strict(),
};
const year = z.coerce.number().int().min(2000).max(2100);

/** One file per request, kept in memory (at most 10 MB) until its type is checked — like task attachments. */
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

/** Stage 8C routes: leave requests. */
export function createLeaveRequestsRouter() {
  const router = Router();
  const v = (req) => req.validated;
  const anyLeave = requireAnyPermission(
    'leave_requests.apply',
    'leave_requests.view_team',
    'leave_requests.approve',
    'leave_requests.approve_all',
  );
  const deciders = requireAnyPermission('leave_requests.approve', 'leave_requests.approve_all');

  router.post(
    '/leave/requests/preview',
    requirePermission('leave_requests.apply'),
    validate(previewSchema),
    async (req, res) => {
      sendSuccess(res, { data: await requests.previewRequest(req.auth, v(req).body) });
    },
  );
  router.post('/leave/requests', requirePermission('leave_requests.apply'), validate(applySchema), async (req, res) => {
    const data = await requests.applyRequest(req.auth, v(req).body, req);
    sendSuccess(res, { status: 201, data, message: `Leave requested (${data.requestNo}).` });
  });
  router.get(
    '/leave/requests/mine',
    requirePermission('leave_requests.apply'),
    validate({ query: z.object({ entityId: id, year }) }),
    async (req, res) => {
      sendSuccess(res, { data: await requests.listMine(req.auth, v(req).query) });
    },
  );
  router.get(
    '/leave/requests/approvals',
    deciders,
    validate({ query: z.object({ entityId: id }) }),
    async (req, res) => {
      sendSuccess(res, { data: await requests.listApprovals(req.auth, v(req).query) });
    },
  );
  router.get(
    '/leave/requests',
    requireAnyPermission('leave_requests.view_team', 'leave_requests.approve_all'),
    validate({
      query: z.object({
        entityId: id,
        from: date,
        to: date,
        status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED']).optional(),
      }),
    }),
    async (req, res) => {
      sendSuccess(res, { data: await requests.listTeam(req.auth, v(req).query) });
    },
  );
  router.get('/leave/requests/:id', anyLeave, validate(idParams), async (req, res) => {
    sendSuccess(res, { data: await requests.getRequest(req.auth, v(req).params.id) });
  });
  router.post('/leave/requests/:id/decide', deciders, validate(decideSchema), async (req, res) => {
    const data = await requests.decideRequest(req.auth, v(req).params.id, v(req).body, req);
    sendSuccess(res, { data, message: data.status === 'APPROVED' ? 'Leave approved.' : 'Leave rejected.' });
  });
  router.post('/leave/requests/:id/cancel', anyLeave, validate(cancelSchema), async (req, res) => {
    const data = await requests.cancelRequest(req.auth, v(req).params.id, v(req).body, req);
    sendSuccess(res, { data, message: 'Leave cancelled.' });
  });

  router.post(
    '/leave/requests/:id/attachments',
    requirePermission('leave_requests.apply'),
    validate(idParams),
    receiveFile,
    async (req, res) => {
      const data = await requests.addAttachment(req.auth, v(req).params.id, req.file, req);
      sendSuccess(res, { status: 201, data, message: 'File attached.' });
    },
  );
  router.get('/leave/requests/:id/attachments/:fileId', anyLeave, validate(fileParams), async (req, res, next) => {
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
  router.delete(
    '/leave/requests/:id/attachments/:fileId',
    requirePermission('leave_requests.apply'),
    validate(fileParams),
    async (req, res) => {
      const data = await requests.removeAttachment(req.auth, v(req).params.id, v(req).params.fileId, req);
      sendSuccess(res, { data, message: 'File removed.' });
    },
  );

  // Calendar and reports (8E, rows 121, 176).
  const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use the format YYYY-MM.');
  const format = z.enum(['json', 'xlsx']).default('json');
  const sendXlsx = (res, buffer, name) => {
    res.set({
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Length': String(buffer.length),
      'Content-Disposition': `attachment; filename="${name}"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(buffer);
  };
  router.get(
    '/leave/calendar',
    requireAnyPermission('leave_requests.view_team', 'leave_requests.approve_all'),
    validate({ query: z.object({ entityId: id, month }) }),
    async (req, res) => {
      sendSuccess(res, { data: await reports.getLeaveCalendar(req.auth, v(req).query) });
    },
  );
  router.get(
    '/leave/reports/balances',
    requirePermission('leave_balances.view_team'),
    validate({ query: z.object({ entityId: id, year, format }) }),
    async (req, res) => {
      const query = v(req).query;
      const data = await reports.balanceReport(req.auth, query);
      if (query.format === 'json') return sendSuccess(res, { data });
      const buffer = await toWorkbook(`Leave balances ${query.year}`, reports.BALANCE_COLUMNS, data.rows);
      return sendXlsx(res, buffer, `leave-balances-${data.entity.code}-${query.year}.xlsx`);
    },
  );
  router.get(
    '/leave/reports/register',
    requireAnyPermission('leave_requests.view_team', 'leave_requests.approve_all'),
    validate({
      query: z.object({
        entityId: id,
        from: date,
        to: date,
        status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED']).optional(),
      }),
    }),
    async (req, res) => {
      const query = v(req).query;
      const rows = await reports.registerRows(req.auth, query);
      const buffer = await toWorkbook('Leave register', reports.REGISTER_COLUMNS, rows);
      return sendXlsx(res, buffer, `leave-register-${query.from}-${query.to}.xlsx`);
    },
  );

  return router;
}
