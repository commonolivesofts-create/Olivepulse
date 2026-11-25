import { Router } from 'express';
import { z } from 'zod';
import { requirePermission } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import { sendSuccess } from '../../utils/response.js';
import { isValidDate } from '../../utils/workTime.js';
import { BREAK_METHODS, POLICY_METHODS } from '../../database/models/hrms.js';
import * as policies from './policies.service.js';

const id = z.coerce.number().int().positive();
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD.')
  .refine(isValidDate, 'Enter a real date.');
const minutes = (max) => z.number().int().min(0, 'Cannot be negative.').max(max, `At most ${max}.`);
const optionalMinutes = (max) => minutes(max).nullable().optional();

const ruleFields = {
  method: z.enum(POLICY_METHODS, { message: 'Choose how punches are read.' }),
  breakMethod: z.enum(BREAK_METHODS).default('FIXED'),
  fullDayMinutes: optionalMinutes(1440),
  halfDayMinutes: optionalMinutes(1440),
  maxBreakMinutes: optionalMinutes(720),
  graceInMinutes: minutes(240).default(0),
  graceOutMinutes: minutes(240).default(0),
  overnightWindowMinutes: minutes(720).default(240),
};
const policyFields = {
  name: z.string().trim().min(1, 'Enter a name.').max(100, 'Use at most 100 characters.'),
  ...ruleFields,
  effectiveFrom: date,
  effectiveTo: date.nullable().optional().default(null),
};

const listSchema = { query: z.object({ entityId: id }) };
const idParams = { params: z.object({ id }) };
const createSchema = {
  body: z.object({ entityId: id, employeeId: id.nullable().optional().default(null), ...policyFields }).strict(),
};
const updateSchema = {
  params: z.object({ id }),
  body: z
    .object({
      name: policyFields.name,
      method: ruleFields.method,
      breakMethod: z.enum(BREAK_METHODS),
      fullDayMinutes: optionalMinutes(1440),
      halfDayMinutes: optionalMinutes(1440),
      maxBreakMinutes: optionalMinutes(720),
      graceInMinutes: minutes(240),
      graceOutMinutes: minutes(240),
      overnightWindowMinutes: minutes(720),
      effectiveFrom: date,
      effectiveTo: date.nullable(),
      status: z.enum(['ACTIVE', 'INACTIVE']),
    })
    .partial()
    .strict(),
};
const simulateSchema = {
  body: z
    .object({
      entityId: id,
      shiftId: id,
      date,
      policy: z.object(ruleFields).strict(),
      punches: z
        .array(
          z
            .object({
              time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM.'),
              nextDay: z.boolean().default(false),
              type: z.enum(['IN', 'OUT', 'UNKNOWN']).default('UNKNOWN'),
            })
            .strict(),
        )
        .max(20, 'At most 20 punches.'),
    })
    .strict(),
};

/** Stage 7C routes: attendance statuses and policies. */
export function createAttendanceRouter() {
  const router = Router();
  const v = (req) => req.validated;
  const manage = requirePermission('attendance_policies.view', 'attendance_policies.manage');

  router.get('/attendance-statuses', requirePermission('attendance_policies.view'), async (req, res) => {
    sendSuccess(res, { data: await policies.listStatuses() });
  });
  router.get(
    '/attendance-policies',
    requirePermission('attendance_policies.view'),
    validate(listSchema),
    async (req, res) => {
      sendSuccess(res, { data: await policies.listPolicies(req.auth, v(req).query) });
    },
  );
  router.get(
    '/attendance-policies/:id',
    requirePermission('attendance_policies.view'),
    validate(idParams),
    async (req, res) => {
      sendSuccess(res, { data: await policies.getPolicy(req.auth, v(req).params.id) });
    },
  );
  router.post('/attendance-policies', manage, validate(createSchema), async (req, res) => {
    const data = await policies.createPolicy(req.auth, v(req).body, req);
    sendSuccess(res, { status: 201, data, message: 'Attendance policy created.' });
  });
  router.patch('/attendance-policies/:id', manage, validate(updateSchema), async (req, res) => {
    const data = await policies.updatePolicy(req.auth, v(req).params.id, v(req).body, req);
    sendSuccess(res, { data, message: 'Attendance policy saved.' });
  });
  router.post(
    '/attendance-policies/simulate',
    requirePermission('attendance_policies.view'),
    validate(simulateSchema),
    async (req, res) => {
      sendSuccess(res, { data: await policies.simulate(req.auth, v(req).body) });
    },
  );

  return router;
}
