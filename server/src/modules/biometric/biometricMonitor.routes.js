import { Router } from 'express';
import { z } from 'zod';
import { requirePermission } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import { sendSuccess } from '../../utils/response.js';
import { isValidDate } from '../../utils/workTime.js';
import { toWorkbook } from '../hrms/attendanceReports.service.js';
import * as monitor from './biometricMonitor.service.js';

const id = z.coerce.number().int().positive();
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD.')
  .refine(isValidDate, 'Enter a real date.');
const instant = (message) => z.iso.datetime({ offset: true, message }).transform((v) => new Date(v));

/** Stage 9C admin routes: health, recovery requests, sync history, settings, sync report (Admin-only by default). */
export function createBiometricMonitorRouter() {
  const router = Router();
  const v = (req) => req.validated;
  const view = requirePermission('biometric.view');
  const manage = requirePermission('biometric.view', 'biometric.manage');

  router.get('/biometric/health', view, validate({ query: z.object({ entityId: id }) }), async (req, res) => {
    sendSuccess(res, { data: await monitor.getHealth(req.auth, v(req).query) });
  });

  router.get('/biometric/recovery', view, validate({ query: z.object({ entityId: id }) }), async (req, res) => {
    sendSuccess(res, { data: await monitor.listRecovery(req.auth, v(req).query) });
  });
  router.post(
    '/biometric/recovery',
    manage,
    validate({
      body: z.object({ deviceId: id, fromAt: instant('Enter the start.'), toAt: instant('Enter the end.') }).strict(),
    }),
    async (req, res) => {
      const data = await monitor.requestRecovery(req.auth, v(req).body, req);
      sendSuccess(res, { status: 201, data, message: 'Re-read queued: the collector picks it up within a minute.' });
    },
  );

  router.get(
    '/biometric/batches',
    view,
    validate({
      query: z.object({
        entityId: id,
        from: date,
        to: date,
        page: z.coerce.number().int().min(1).default(1),
        limit: z.coerce.number().int().min(1).max(200).default(50),
      }),
    }),
    async (req, res) => {
      const { items, meta } = await monitor.listBatches(req.auth, v(req).query);
      sendSuccess(res, { data: items, meta });
    },
  );

  router.get('/biometric/settings', view, async (req, res) => {
    sendSuccess(res, { data: await monitor.getSettings() });
  });
  router.put(
    '/biometric/settings',
    manage,
    validate({ body: z.object({ repeatMinutes: z.number().int().min(0).max(30) }).strict() }),
    async (req, res) => {
      sendSuccess(res, { data: await monitor.saveSettings(v(req).body, req), message: 'Settings saved.' });
    },
  );

  router.get(
    '/biometric/reports/sync',
    view,
    validate({
      query: z.object({ entityId: id, from: date, to: date, format: z.enum(['json', 'xlsx']).default('json') }),
    }),
    async (req, res) => {
      const query = v(req).query;
      const data = await monitor.syncReport(req.auth, query);
      if (query.format === 'json') return sendSuccess(res, { data });
      const buffer = await toWorkbook('Biometric sync', monitor.SYNC_COLUMNS, data.rows);
      res.set({
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Length': String(buffer.length),
        'Content-Disposition': `attachment; filename="biometric-sync-${data.entity.code}-${query.from}-${query.to}.xlsx"`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      return res.end(buffer);
    },
  );

  return router;
}
