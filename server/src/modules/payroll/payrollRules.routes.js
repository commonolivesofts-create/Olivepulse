import { Router } from 'express';
import { z } from 'zod';
import { requirePermission } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import { sendSuccess } from '../../utils/response.js';
import { isValidDate } from '../../utils/workTime.js';
import {
  DIVISOR_METHODS,
  PENALTY_METHODS,
  PENALTY_TYPES,
  ROUNDING,
  STATUTORY_TYPES,
} from '../../database/models/payroll.js';
import * as rules from './payrollRules.service.js';

const id = z.coerce.number().int().positive();
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD.')
  .refine(isValidDate, 'Enter a real date.');
const money = (label) =>
  z
    .number({ message: `Enter ${label}.` })
    .min(0, 'Cannot be negative.')
    .max(9999999999.99, 'The amount is too large.')
    .refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, 'Use at most 2 decimals.');
const percent = z.number({ message: 'Enter a percent.' }).min(0, 'Use 0 to 100.').max(100, 'Use 0 to 100.');
const day = (max) => z.number().int().min(1, `Use 1 to ${max}.`).max(max, `Use 1 to ${max}.`);
const status = z.enum(['ACTIVE', 'INACTIVE']);
const dates = { effectiveFrom: date, effectiveTo: date.nullable().optional() };
const code = z
  .string()
  .trim()
  .min(1, 'Enter a code.')
  .max(20, 'Use at most 20 characters.')
  .transform((v) => v.toUpperCase())
  .pipe(z.string().regex(/^[A-Z][A-Z0-9_]*$/, 'Start with a letter; use letters, digits and underscore only.'));
const name = z.string().trim().min(1, 'Enter a name.').max(100, 'Use at most 100 characters.');

const settingFields = {
  periodStartDay: day(28),
  attendanceCutoffDay: day(31).nullable().optional(),
  paymentDay: day(31).nullable().optional(),
  divisorMethod: z.enum(DIVISOR_METHODS),
  fixedDivisor: day(31).nullable().optional(),
  rounding: z.enum(ROUNDING),
  ...dates,
};
const slab = z
  .object({
    fromAmount: money('the lower limit'),
    toAmount: money('the upper limit').nullable().optional(),
    amount: money('the amount'),
    month: z.number().int().min(1).max(12).nullable().optional(),
  })
  .strict();
const ruleFields = {
  name,
  employeeRate: percent.nullable().optional(),
  employerRate: percent.nullable().optional(),
  baseComponentIds: z.array(id).max(30).optional(),
  baseCeiling: money('the ceiling').nullable().optional(),
  eligibilityMaxGross: money('the gross limit').nullable().optional(),
  deductionComponentId: id,
  employerComponentId: id.nullable().optional(),
  slabs: z.array(slab).max(50).optional(),
  ...dates,
};
const penaltyFields = {
  method: z.enum(PENALTY_METHODS),
  value: money('the amount').nullable().optional(),
  freeOccurrences: z.number().int().min(0).max(31).nullable().optional(),
  afterN: z.number().int().min(1).max(31).nullable().optional(),
  ...dates,
};
const adjustmentFields = {
  code,
  name,
  kind: z.enum(['EARNING', 'DEDUCTION']),
  componentId: id.nullable().optional(),
  reasonRequired: z.boolean(),
};
const entityQuery = { query: z.object({ entityId: id, status: status.optional() }) };

/** Stage 10B routes: payroll settings, statutory rules, penalty rules and adjustment types (payroll_setup.*). */
export function createPayrollRulesRouter() {
  const router = Router();
  const v = (req) => req.validated;
  const view = requirePermission('payroll_setup.view');
  const manage = requirePermission('payroll_setup.view', 'payroll_setup.manage');
  const params = { params: z.object({ id }) };

  // [path, list, create, update, create body, update body, messages, singular]
  const resources = [
    [
      '/payroll/settings',
      rules.listSettings,
      rules.createSetting,
      rules.updateSetting,
      z.object({ entityId: id, ...settingFields }).strict(),
      z.object(settingFields).partial().strict(),
      'Payroll setting',
    ],
    [
      '/payroll/statutory-rules',
      rules.listStatutoryRules,
      rules.createStatutoryRule,
      rules.updateStatutoryRule,
      z.object({ entityId: id, ruleType: z.enum(STATUTORY_TYPES), ...ruleFields }).strict(),
      z
        .object({ ...ruleFields, status })
        .partial()
        .strict(),
      'Statutory rule',
    ],
    [
      '/payroll/penalty-rules',
      rules.listPenaltyRules,
      rules.createPenaltyRule,
      rules.updatePenaltyRule,
      z
        .object({
          entityId: id,
          employeeId: id.nullable().optional(),
          penaltyType: z.enum(PENALTY_TYPES),
          ...penaltyFields,
        })
        .strict(),
      z
        .object({ ...penaltyFields, status })
        .partial()
        .strict(),
      'Penalty rule',
    ],
    [
      '/payroll/adjustment-types',
      rules.listAdjustmentTypes,
      rules.createAdjustmentType,
      rules.updateAdjustmentType,
      z
        .object({ entityId: id, ...adjustmentFields })
        .partial({ reasonRequired: true })
        .strict(),
      z
        .object({ ...adjustmentFields, status })
        .partial()
        .strict(),
      'Adjustment type',
    ],
  ];

  for (const [path, list, create, update, createBody, updateBody, label] of resources) {
    router.get(path, view, validate(entityQuery), async (req, res) => {
      sendSuccess(res, { data: await list(req.auth, v(req).query) });
    });
    router.post(path, manage, validate({ body: createBody }), async (req, res) => {
      const data = await create(req.auth, v(req).body, req);
      sendSuccess(res, { status: 201, data, message: `${label} created.` });
    });
    router.patch(`${path}/:id`, manage, validate({ ...params, body: updateBody }), async (req, res) => {
      const data = await update(req.auth, v(req).params.id, v(req).body, req);
      sendSuccess(res, { data, message: `${label} saved.` });
    });
  }

  return router;
}
