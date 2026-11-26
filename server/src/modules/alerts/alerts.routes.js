import { Router } from 'express';
import { z } from 'zod';
import { requirePermission } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import { sendSuccess } from '../../utils/response.js';
import * as alerts from './alerts.service.js';

const whole = (min, max, label) =>
  z
    .number({ message: `Enter ${label}.` })
    .int()
    .min(min, `At least ${min}.`)
    .max(max, `At most ${max}.`);

/** Stage 13B routes: operational alerts (alerts.*). */
export function createAlertsRouter() {
  const router = Router();
  const v = (req) => req.validated;

  router.get(
    '/alerts',
    requirePermission('alerts.view'),
    validate({ query: z.object({ status: z.enum(['OPEN', 'RESOLVED', 'ALL']).optional() }).strict() }),
    async (req, res) => {
      sendSuccess(res, { data: await alerts.listAlerts(req.auth, v(req).query) });
    },
  );
  router.get('/alerts/settings', requirePermission('alerts.view'), async (req, res) => {
    sendSuccess(res, { data: await alerts.getThresholds() });
  });
  router.put(
    '/alerts/settings',
    requirePermission('alerts.view', 'alerts.configure'),
    validate({
      body: z
        .object({
          collectorOfflineMinutes: whole(5, 1440, 'the minutes').optional(),
          recoveryLookbackDays: whole(1, 60, 'the days').optional(),
          backlogDays: whole(1, 60, 'the days').optional(),
          backlogCount: whole(1, 1000, 'the number of requests').optional(),
        })
        .strict(),
    }),
    async (req, res) => {
      const data = await alerts.saveThresholds(v(req).body, req);
      sendSuccess(res, { data, message: 'Alert thresholds saved.' });
    },
  );
  router.post('/alerts/check', requirePermission('alerts.view', 'alerts.configure'), async (req, res) => {
    const data = await alerts.runChecks();
    sendSuccess(res, {
      data,
      message: `Checked: ${data.opened} new, ${data.stillOpen} still open, ${data.resolved} resolved.`,
    });
  });
  router.post(
    '/alerts/:id/acknowledge',
    requirePermission('alerts.view'),
    validate({ params: z.object({ id: z.coerce.number().int().positive() }) }),
    async (req, res) => {
      const data = await alerts.acknowledge(req.auth, v(req).params.id, req);
      sendSuccess(res, { data, message: 'Alert acknowledged.' });
    },
  );

  return router;
}
