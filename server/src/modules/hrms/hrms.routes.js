import { Router } from 'express';
import { z } from 'zod';
import { requireAnyPermission, requirePermission } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import { sendSuccess } from '../../utils/response.js';
import { isValidDate, isValidTimeZone } from '../../utils/workTime.js';
import { ENTITY_STATUSES, ENTITY_TYPES } from '../../database/models/hrms.js';
import * as entities from './entities.service.js';
import * as service from './hrms.service.js';

const id = z.coerce.number().int().positive();
const idParams = { params: z.object({ id }) };
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD.')
  .refine(isValidDate, 'Enter a real date.');
const optionalText = (max) =>
  z
    .string()
    .trim()
    .max(max, `Use at most ${max} characters.`)
    .transform((value) => (value === '' ? null : value))
    .nullable()
    .optional();

const entityFields = {
  code: z
    .string()
    .trim()
    .min(1, 'Enter a code.')
    .max(20, 'Use at most 20 characters.')
    .regex(/^[A-Za-z0-9._-]+$/, 'Use letters, digits, dot, dash or underscore only.')
    .transform((value) => value.toUpperCase()),
  name: z.string().trim().min(1, 'Enter a name.').max(150, 'Use at most 150 characters.'),
  entityType: z.enum(ENTITY_TYPES, { message: 'Choose a type.' }),
  timezone: z.string().refine(isValidTimeZone, 'Choose a valid time zone.'),
  address: optionalText(500),
  email: z
    .union([z.literal('').transform(() => null), z.email('Enter a valid email address.').max(254)])
    .nullable()
    .optional(),
  phone: optionalText(30),
  status: z.enum(ENTITY_STATUSES, { message: 'Choose a status.' }),
};

const listSchema = { query: z.object({ status: z.enum(ENTITY_STATUSES).optional() }) };
const createSchema = { body: z.object(entityFields).partial({ status: true }).strict() };
const updateSchema = { params: z.object({ id }), body: z.object(entityFields).partial().strict() };
const homeSchema = { query: z.object({ entityId: id }) };
const moduleAccessSchema = {
  params: z.object({ id }),
  body: z.object({ tasksEnabled: z.boolean(), hrmsEnabled: z.boolean() }).strict(),
};
const assignmentSchema = {
  params: z.object({ id }),
  body: z
    .object({
      entityId: id,
      isPrimary: z.boolean().default(false),
      effectiveFrom: date,
      effectiveTo: date.nullable().optional().default(null),
    })
    .strict(),
};
const endSchema = { params: z.object({ id }), body: z.object({ effectiveTo: date }).strict() };

/** HRMS foundation routes (Stage 7A). Permissions here; scope and business rules in the services. */
export function createHrmsRouter() {
  const router = Router();
  const v = (req) => req.validated;

  router.get('/hrms/context', requirePermission('hrms.view'), async (req, res) => {
    sendSuccess(res, { data: await service.getContext(req.auth) });
  });

  router.get('/hrms/home', requirePermission('hrms.view'), validate(homeSchema), async (req, res) => {
    sendSuccess(res, { data: await service.getHome(req.auth, v(req).query.entityId) });
  });

  router.get('/entities', requirePermission('entities.view'), validate(listSchema), async (req, res) => {
    sendSuccess(res, { data: await entities.listEntities(v(req).query) });
  });

  router.get('/entities/:id', requirePermission('entities.view'), validate(idParams), async (req, res) => {
    sendSuccess(res, { data: await entities.getEntity(v(req).params.id) });
  });

  router.post(
    '/entities',
    requirePermission('entities.view', 'entities.manage'),
    validate(createSchema),
    async (req, res) => {
      const data = await entities.createEntity(v(req).body, req);
      sendSuccess(res, { status: 201, data, message: 'Entity created.' });
    },
  );

  router.patch(
    '/entities/:id',
    requirePermission('entities.view', 'entities.manage'),
    validate(updateSchema),
    async (req, res) => {
      const data = await entities.updateEntity(v(req).params.id, v(req).body, req);
      sendSuccess(res, { data, message: 'Entity saved.' });
    },
  );

  router.get(
    '/employees/:id/hrms',
    requireAnyPermission('module_access.manage', 'entities.manage'),
    validate(idParams),
    async (req, res) => {
      sendSuccess(res, { data: await service.getEmployeeHrms(req.auth, v(req).params.id) });
    },
  );

  router.put(
    '/employees/:id/module-access',
    requirePermission('module_access.manage'),
    validate(moduleAccessSchema),
    async (req, res) => {
      const data = await service.setModuleAccess(req.auth, v(req).params.id, v(req).body, req);
      sendSuccess(res, { data, message: 'Module access saved.' });
    },
  );

  router.post(
    '/employees/:id/entity-assignments',
    requirePermission('entities.view', 'entities.manage'),
    validate(assignmentSchema),
    async (req, res) => {
      const data = await service.addAssignment(req.auth, v(req).params.id, v(req).body, req);
      sendSuccess(res, { status: 201, data, message: 'Entity assignment added.' });
    },
  );

  router.post(
    '/entity-assignments/:id/end',
    requirePermission('entities.view', 'entities.manage'),
    validate(endSchema),
    async (req, res) => {
      const data = await service.endAssignment(req.auth, v(req).params.id, v(req).body, req);
      sendSuccess(res, { data, message: 'Entity assignment ended.' });
    },
  );

  return router;
}
