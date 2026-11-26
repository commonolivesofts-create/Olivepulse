import { Router } from 'express';
import { z } from 'zod';
import { requirePermission } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import { sendSuccess } from '../../utils/response.js';
import { isValidDate } from '../../utils/workTime.js';
import { CALC_METHODS, CHANGE_TYPES, COMPONENT_KINDS, COMPONENT_NATURES } from '../../database/models/payroll.js';
import * as setup from './payrollSetup.service.js';
import * as salaries from './salaries.service.js';

const id = z.coerce.number().int().positive();
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD.')
  .refine(isValidDate, 'Enter a real date.');
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use the format YYYY-MM.');
const money = (label) =>
  z
    .number({ message: `Enter ${label}.` })
    .min(0, `${label[0].toUpperCase()}${label.slice(1)} cannot be negative.`)
    .max(9999999999.99, 'The amount is too large.')
    .refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, 'Use at most 2 decimals.');
const reason = z
  .string({ message: 'Give the reason.' })
  .trim()
  .min(3, 'Give the reason.')
  .max(500, 'Use at most 500 characters.');
// Codes are used inside formulas, so: a letter first, then letters, digits or underscore.
const code = z
  .string()
  .trim()
  .min(1, 'Enter a code.')
  .max(20, 'Use at most 20 characters.')
  .transform((v) => v.toUpperCase())
  .pipe(z.string().regex(/^[A-Z][A-Z0-9_]*$/, 'Start with a letter; use letters, digits and underscore only.'));
const name = z.string().trim().min(1, 'Enter a name.').max(100, 'Use at most 100 characters.');
const optionalText = (max) =>
  z
    .string()
    .trim()
    .max(max, `Use at most ${max} characters.`)
    .transform((v) => v || null)
    .nullable()
    .optional();
const status = z.enum(['ACTIVE', 'INACTIVE']);

const componentFields = {
  code,
  name,
  kind: z.enum(COMPONENT_KINDS),
  nature: z.enum(COMPONENT_NATURES),
  isTaxable: z.boolean(),
  affectedByLop: z.boolean(),
  displayOrder: z.number().int().min(0).max(999),
};
const line = z
  .object({
    componentId: id,
    calcMethod: z.enum(CALC_METHODS),
    amount: money('the amount').nullable().optional(),
    percent: z.number().min(0, 'Use 0 to 100.').max(100, 'Use 0 to 100.').nullable().optional(),
    percentOfComponentId: id.nullable().optional(),
    formula: z.string().trim().max(500, 'Use at most 500 characters.').nullable().optional(),
  })
  .strict();
const structureFields = {
  code,
  name,
  applicableCategory: optionalText(100),
  effectiveFrom: date,
  effectiveTo: date.nullable().optional(),
  lines: z.array(line).min(1, 'Add at least one component.').max(60, 'At most 60 components.'),
};
const upper = (pattern, message) =>
  z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .pipe(z.string().regex(pattern, message))
    .nullable()
    .optional()
    .or(z.literal('').transform(() => null));

const entityQuery = { query: z.object({ entityId: id, status: status.optional() }) };

/** Stage 10A routes: salary components and structures, employee salaries, holds and payroll profiles. */
export function createPayrollRouter() {
  const router = Router();
  const v = (req) => req.validated;
  const viewSetup = requirePermission('payroll_setup.view');
  const manageSetup = requirePermission('payroll_setup.view', 'payroll_setup.manage');
  const viewSalaries = requirePermission('salaries.view');
  const manageSalaries = requirePermission('salaries.view', 'salaries.manage');

  /* ----- components ----- */
  router.get('/payroll/components', viewSetup, validate(entityQuery), async (req, res) => {
    sendSuccess(res, { data: await setup.listComponents(req.auth, v(req).query) });
  });
  router.post(
    '/payroll/components',
    manageSetup,
    validate({
      body: z
        .object({ entityId: id, ...componentFields })
        .partial({ nature: true, isTaxable: true, affectedByLop: true, displayOrder: true })
        .strict(),
    }),
    async (req, res) => {
      const data = await setup.createComponent(req.auth, v(req).body, req);
      sendSuccess(res, { status: 201, data, message: 'Salary component created.' });
    },
  );
  router.patch(
    '/payroll/components/:id',
    manageSetup,
    validate({
      params: z.object({ id }),
      body: z
        .object({ ...componentFields, status })
        .partial()
        .strict(),
    }),
    async (req, res) => {
      const data = await setup.updateComponent(req.auth, v(req).params.id, v(req).body, req);
      sendSuccess(res, { data, message: 'Salary component saved.' });
    },
  );

  /* ----- structures ----- */
  router.get('/payroll/structures', viewSetup, validate(entityQuery), async (req, res) => {
    sendSuccess(res, { data: await setup.listStructures(req.auth, v(req).query) });
  });
  router.get('/payroll/structures/:id', viewSetup, validate({ params: z.object({ id }) }), async (req, res) => {
    sendSuccess(res, { data: await setup.getStructure(req.auth, v(req).params.id) });
  });
  router.post(
    '/payroll/structures',
    manageSetup,
    validate({ body: z.object({ entityId: id, ...structureFields }).strict() }),
    async (req, res) => {
      const data = await setup.createStructure(req.auth, v(req).body, req);
      sendSuccess(res, { status: 201, data, message: 'Salary structure created.' });
    },
  );
  router.patch(
    '/payroll/structures/:id',
    manageSetup,
    validate({
      params: z.object({ id }),
      body: z
        .object({ ...structureFields, status })
        .partial()
        .strict(),
    }),
    async (req, res) => {
      const data = await setup.updateStructure(req.auth, v(req).params.id, v(req).body, req);
      sendSuccess(res, { data, message: 'Salary structure saved.' });
    },
  );
  router.get(
    '/payroll/structures/:id/preview',
    viewSetup,
    validate({ params: z.object({ id }), query: z.object({ gross: z.coerce.number().positive().max(9999999999) }) }),
    async (req, res) => {
      sendSuccess(res, { data: await setup.previewStructure(req.auth, v(req).params.id, v(req).query.gross) });
    },
  );

  /* ----- employee salaries ----- */
  router.get(
    '/payroll/salaries',
    viewSalaries,
    validate({ query: z.object({ entityId: id, date: date.optional() }) }),
    async (req, res) => {
      sendSuccess(res, { data: await salaries.listSalaries(req.auth, v(req).query) });
    },
  );
  router.get(
    '/payroll/salaries/pending',
    viewSalaries,
    validate({ query: z.object({ entityId: id }) }),
    async (req, res) => {
      sendSuccess(res, { data: await salaries.listPending(req.auth, v(req).query) });
    },
  );
  router.get(
    '/payroll/salaries/:employeeId',
    viewSalaries,
    validate({ params: z.object({ employeeId: id }), query: z.object({ entityId: id, date: date.optional() }) }),
    async (req, res) => {
      const { entityId, date: day } = v(req).query;
      const data = await salaries.getEmployeeSalary(req.auth, {
        entityId,
        employeeId: v(req).params.employeeId,
        date: day,
      });
      sendSuccess(res, { data });
    },
  );
  router.post(
    '/payroll/salaries',
    manageSalaries,
    validate({
      body: z
        .object({
          entityId: id,
          employeeId: id,
          structureId: id,
          baseAmount: money('the monthly gross').pipe(z.number().positive('Enter the monthly gross.')),
          effectiveFrom: date,
          changeType: z.enum(CHANGE_TYPES),
          reason,
        })
        .strict(),
    }),
    async (req, res) => {
      const data = await salaries.proposeSalary(req.auth, v(req).body, req);
      sendSuccess(res, { status: 201, data, message: 'Salary change sent for approval.' });
    },
  );
  router.post(
    '/payroll/salaries/:id/decision',
    requirePermission('salaries.view', 'salaries.approve'),
    validate({
      params: z.object({ id }),
      body: z
        .object({ decision: z.enum(['APPROVE', 'REJECT']), remark: optionalText(500) })
        .strict()
        .refine((b) => b.decision === 'APPROVE' || (b.remark && b.remark.length >= 3), {
          message: 'Give the reason for rejecting.',
          path: ['remark'],
        }),
    }),
    async (req, res) => {
      const data = await salaries.decideSalary(req.auth, v(req).params.id, v(req).body, req);
      sendSuccess(res, {
        data,
        message: data.status === 'APPROVED' ? 'Salary change approved.' : 'Salary change rejected.',
      });
    },
  );

  /* ----- holds ----- */
  router.post(
    '/payroll/holds',
    manageSalaries,
    validate({ body: z.object({ entityId: id, employeeId: id, fromMonth: month, reason }).strict() }),
    async (req, res) => {
      const data = await salaries.holdSalary(req.auth, v(req).body, req);
      sendSuccess(res, { status: 201, data, message: 'Salary put on hold.' });
    },
  );
  router.post(
    '/payroll/holds/:id/release',
    manageSalaries,
    validate({ params: z.object({ id }), body: z.object({ reason }).strict() }),
    async (req, res) => {
      const data = await salaries.releaseHold(req.auth, v(req).params.id, v(req).body, req);
      sendSuccess(res, { data, message: 'Salary released.' });
    },
  );

  /* ----- payroll profile ----- */
  router.put(
    '/payroll/profiles/:employeeId',
    manageSalaries,
    validate({
      params: z.object({ employeeId: id }),
      body: z
        .object({
          entityId: id,
          pan: upper(/^[A-Z]{5}[0-9]{4}[A-Z]$/, 'A PAN looks like ABCDE1234F.'),
          uan: z
            .string()
            .trim()
            .regex(/^\d{12}$/, 'A UAN has 12 digits.')
            .nullable()
            .optional()
            .or(z.literal('').transform(() => null)),
          esicNo: z
            .string()
            .trim()
            .regex(/^\d{10,17}$/, 'An ESIC number has 10 to 17 digits.')
            .nullable()
            .optional()
            .or(z.literal('').transform(() => null)),
          pfApplicable: z.boolean(),
          esicApplicable: z.boolean(),
          ptApplicable: z.boolean(),
          bankName: optionalText(100),
          // Write-only: leave it out to keep the saved number, null to remove it.
          bankAccount: z
            .string()
            .trim()
            .regex(/^\d{6,18}$/, 'Enter 6 to 18 digits, without spaces.')
            .nullable()
            .optional(),
          ifsc: upper(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'An IFSC looks like SBIN0001234.'),
          accountHolder: optionalText(150),
        })
        .strict(),
    }),
    async (req, res) => {
      const data = await salaries.saveProfile(req.auth, { ...v(req).body, employeeId: v(req).params.employeeId }, req);
      sendSuccess(res, { data, message: 'Payroll profile saved.' });
    },
  );

  return router;
}
