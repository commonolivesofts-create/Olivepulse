import { Router } from 'express';
import { z } from 'zod';
import { requireAnyPermission, requirePermission } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import { sendSuccess } from '../../utils/response.js';
import { isValidDate } from '../../utils/workTime.js';
import { CHANGE_KINDS } from '../../database/models/org.js';
import * as hr from './hrProfile.service.js';

const id = z.coerce.number().int().positive();
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD.')
  .refine(isValidDate, 'Enter a real date.');
const text = (max) =>
  z
    .string()
    .trim()
    .max(max, `Use at most ${max} characters.`)
    .transform((v) => v || null)
    .nullable()
    .optional();
const params = { params: z.object({ id }) };

/** Stage 11B routes: the employee HR profile (employee_hr.*). */
export function createHrProfileRouter() {
  const router = Router();
  const v = (req) => req.validated;
  const anyView = requireAnyPermission('employee_hr.view', 'employee_hr.view_own');

  router.get('/employees/:id/hr-profile', anyView, validate(params), async (req, res) => {
    sendSuccess(res, { data: await hr.getHrProfile(req.auth, v(req).params.id) });
  });
  router.put(
    '/employees/:id/personal-profile',
    anyView,
    validate({
      ...params,
      body: z
        .object({
          dateOfBirth: date.nullable().optional(),
          gender: text(20),
          personalEmail: z
            .string()
            .trim()
            .max(254)
            .email('Enter a valid email address.')
            .nullable()
            .optional()
            .or(z.literal('').transform(() => null)),
          personalPhone: text(30),
          address: text(500),
          emergencyName: text(150),
          emergencyRelation: text(50),
          emergencyPhone: text(30),
        })
        .strict(),
    }),
    async (req, res) => {
      const data = await hr.savePersonal(req.auth, v(req).params.id, v(req).body, req);
      sendSuccess(res, { data, message: 'Personal details saved.' });
    },
  );
  router.post(
    '/employees/:id/employment-records',
    requirePermission('employee_hr.view', 'employee_hr.manage'),
    validate({
      ...params,
      body: z
        .object({
          entityId: id,
          effectiveFrom: date,
          changeType: z.enum(CHANGE_KINDS),
          locationId: id.nullable().optional(),
          departmentId: id.nullable().optional(),
          designationId: id.nullable().optional(),
          employeeTypeId: id.nullable().optional(),
          gradeId: id.nullable().optional(),
          costCenterId: id.nullable().optional(),
          employmentStatusId: id.optional(),
          probationEnd: date.nullable().optional(),
          noticeDays: z.number().int().min(0).max(365).nullable().optional(),
          relievingDate: date.nullable().optional(),
          reason: z.string({ message: 'Give the reason.' }).trim().min(3, 'Give the reason.').max(500),
        })
        .strict(),
    }),
    async (req, res) => {
      const data = await hr.addRecord(req.auth, v(req).params.id, v(req).body, req);
      sendSuccess(res, { status: 201, data, message: 'Employment record added.' });
    },
  );

  return router;
}
