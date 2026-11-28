import { Router } from 'express';
import { z } from 'zod';
import { requirePermission } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import { sendSuccess } from '../../utils/response.js';
import { isValidDate } from '../../utils/workTime.js';
import { requireEntityAccess } from '../hrms/hrms.service.js';
import * as setup from './biometricSetup.service.js';
import * as intake from './biometricIntake.service.js';

const id = z.coerce.number().int().positive();
const idParams = { params: z.object({ id }) };
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD.')
  .refine(isValidDate, 'Enter a real date.');
const code = (label) =>
  z
    .string()
    .trim()
    .min(1, `Enter the ${label} code.`)
    .max(30, 'Use at most 30 characters.')
    .regex(/^[A-Za-z0-9._-]+$/, 'Use letters, digits, dot, dash or underscore only.')
    .transform((v) => v.toUpperCase());
const text = (max, message) => z.string().trim().min(1, message).max(max, `Use at most ${max} characters.`);
const optionalText = (max) =>
  z
    .string()
    .trim()
    .max(max, `Use at most ${max} characters.`)
    .transform((v) => (v === '' ? null : v))
    .nullable()
    .optional();
// IPv4 or a host name of the local network.
const address = z
  .string()
  .trim()
  .min(1, 'Enter the device address.')
  .max(45)
  .regex(/^[A-Za-z0-9.-]+$/, 'Enter an IP address such as 192.168.1.201.');

const deviceFields = {
  collectorId: id,
  code: code('device'),
  name: text(150, 'Enter a name.'),
  model: text(100, 'Enter the model, e.g. eSSL K90 Pro.'),
  serialNo: optionalText(100),
  ipAddress: address,
  port: z.number().int().min(1).max(65535).default(4370),
  locationLabel: optionalText(150),
  goLiveAt: z.iso
    .datetime({ offset: true, message: 'Enter the go-live date and time.' })
    .transform((v) => new Date(v))
    .nullable()
    .optional(),
};

/** Stage 9A routes: collectors, devices and employee device IDs (Admin-only by default). */
export function createBiometricSetupRouter() {
  const router = Router();
  const v = (req) => req.validated;
  const view = requirePermission('biometric.view');
  const manage = requirePermission('biometric.view', 'biometric.manage');

  router.get('/biometric/collectors', view, async (req, res) => {
    sendSuccess(res, { data: await setup.listCollectors() });
  });
  router.post(
    '/biometric/collectors',
    manage,
    validate({
      body: z
        .object({ code: code('collector'), machineLabel: text(150, 'Describe the PC, e.g. School office PC.') })
        .strict(),
    }),
    async (req, res) => {
      const data = await setup.createCollector(req.auth, v(req).body, req);
      sendSuccess(res, { status: 201, data, message: 'Collector created. Copy the key now: it is shown only once.' });
    },
  );
  router.patch(
    '/biometric/collectors/:id',
    manage,
    validate({ params: z.object({ id }), body: z.object({ machineLabel: text(150, 'Describe the PC.') }).strict() }),
    async (req, res) => {
      sendSuccess(res, {
        data: await setup.updateCollector(req.auth, v(req).params.id, v(req).body, req),
        message: 'Collector saved.',
      });
    },
  );
  router.post('/biometric/collectors/:id/rotate-key', manage, validate(idParams), async (req, res) => {
    const data = await setup.rotateCollectorKey(req.auth, v(req).params.id, req);
    sendSuccess(res, {
      data,
      message: 'New key made; the old key no longer works. Copy it now: it is shown only once.',
    });
  });
  router.post('/biometric/collectors/:id/revoke', manage, validate(idParams), async (req, res) => {
    sendSuccess(res, {
      data: await setup.revokeCollector(req.auth, v(req).params.id, req),
      message: 'Collector key revoked.',
    });
  });

  router.get('/biometric/devices', view, validate({ query: z.object({ entityId: id }) }), async (req, res) => {
    sendSuccess(res, { data: await setup.listDevices(req.auth, v(req).query) });
  });
  router.post(
    '/biometric/devices',
    manage,
    validate({ body: z.object({ entityId: id, ...deviceFields }).strict() }),
    async (req, res) => {
      sendSuccess(res, {
        status: 201,
        data: await setup.createDevice(req.auth, v(req).body, req),
        message: 'Device added.',
      });
    },
  );
  router.patch(
    '/biometric/devices/:id',
    manage,
    validate({
      params: z.object({ id }),
      body: z
        .object({ ...deviceFields, status: z.enum(['ACTIVE', 'INACTIVE']) })
        .partial()
        .strict(),
    }),
    async (req, res) => {
      const data = await setup.updateDevice(req.auth, v(req).params.id, v(req).body, req);
      // A moved go-live may make stored punches usable.
      if (v(req).body.goLiveAt !== undefined) await intake.reprocess({ deviceId: data.id }, req);
      sendSuccess(res, { data, message: 'Device saved.' });
    },
  );

  // Shared device: the entities it serves (the owner entity is always kept).
  router.put(
    '/biometric/devices/:id/entities',
    manage,
    validate({ params: z.object({ id }), body: z.object({ entityIds: z.array(id).max(20) }).strict() }),
    async (req, res) => {
      const data = await setup.setDeviceEntities(req.auth, v(req).params.id, v(req).body, req);
      sendSuccess(res, { data, message: 'Device entities saved.' });
    },
  );

  router.get(
    '/biometric/mappings',
    view,
    validate({ query: z.object({ entityId: id, deviceId: id.optional(), employeeId: id.optional() }) }),
    async (req, res) => {
      sendSuccess(res, { data: await setup.listMappings(req.auth, v(req).query) });
    },
  );
  router.post(
    '/biometric/mappings',
    manage,
    validate({
      body: z
        .object({
          deviceId: id,
          employeeId: id,
          deviceUserId: z
            .string()
            .trim()
            .min(1, 'Enter the user ID on the device.')
            .max(32, 'Use at most 32 characters.')
            .regex(/^[A-Za-z0-9_-]+$/, 'Use the user number shown on the device.'),
          effectiveFrom: date,
          effectiveTo: date.nullable().optional(),
        })
        .strict(),
    }),
    async (req, res) => {
      const data = await setup.createMapping(req.auth, v(req).body, req);
      // Punches that waited for this mapping are matched now (row 76).
      const redone = await intake.reprocess({ deviceId: data.device.id, deviceUserId: data.deviceUserId }, req);
      sendSuccess(res, {
        status: 201,
        data: { ...data, reprocessed: redone },
        message: redone.mapped ? `Device ID mapped; ${redone.mapped} waiting punch(es) used.` : 'Device ID mapped.',
      });
    },
  );
  router.post(
    '/biometric/mappings/:id/end',
    manage,
    validate({ params: z.object({ id }), body: z.object({ effectiveTo: date }).strict() }),
    async (req, res) => {
      sendSuccess(res, {
        data: await setup.endMapping(req.auth, v(req).params.id, v(req).body, req),
        message: 'Mapping ended.',
      });
    },
  );

  router.get(
    '/biometric/raw-punches',
    requirePermission('biometric.view', 'biometric.view_raw'),
    validate({
      query: z.object({
        entityId: id,
        from: date,
        to: date,
        deviceId: id.optional(),
        deviceUserId: z.string().max(32).optional(),
        result: z.enum(['MAPPED', 'UNMAPPED', 'BEFORE_GO_LIVE', 'INVALID', 'REPEAT', 'CONFLICT']).optional(),
        page: z.coerce.number().int().min(1).default(1),
        limit: z.coerce.number().int().min(1).max(200).default(50),
      }),
    }),
    async (req, res) => {
      const { items, meta } = await intake.listRaw(req.auth, v(req).query);
      sendSuccess(res, { data: items, meta });
    },
  );
  router.post(
    '/biometric/raw-punches/reprocess',
    requirePermission('biometric.view', 'biometric.view_raw', 'biometric.manage'),
    validate({ body: z.object({ entityId: id, deviceId: id.optional() }).strict() }),
    async (req, res) => {
      const { entityId, deviceId } = v(req).body;
      await requireEntityAccess(req.auth, entityId);
      const data = await intake.reprocess({ entityId, deviceId }, req);
      sendSuccess(res, { data, message: `${data.checked} checked, ${data.mapped} now used.` });
    },
  );

  return router;
}
