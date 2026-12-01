import { Router } from 'express';
import { z } from 'zod';
import { requireAnyPermission, requirePermission } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import { sendSuccess } from '../../utils/response.js';
import { isValidDate } from '../../utils/workTime.js';
import { ACCRUAL_CYCLES } from '../../database/models/leave.js';
import * as setup from './leaveSetup.service.js';
import * as balances from './leaveBalances.service.js';
import * as credits from './leaveCredits.service.js';
import * as annual from './annualLeave.service.js';

const id = z.coerce.number().int().positive();
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD.')
  .refine(isValidDate, 'Enter a real date.');
const year = z.coerce.number().int().min(2000).max(2100);
/** Days in steps of half a day. */
const days = (label) =>
  z
    .number({ message: `Enter ${label}.` })
    .refine((n) => Number.isInteger(n * 2), 'Use whole or half days, e.g. 1 or 1.5.');
const reason = z
  .string({ message: 'Give the reason.' })
  .trim()
  .min(3, 'Give the reason.')
  .max(500, 'Use at most 500 characters.');

const typeFields = {
  code: z
    .string()
    .trim()
    .min(1, 'Enter a code.')
    .max(20, 'Use at most 20 characters.')
    .regex(/^[A-Za-z0-9._-]+$/, 'Use letters, digits, dot, dash or underscore only.')
    .transform((v) => v.toUpperCase()),
  name: z.string().trim().min(1, 'Enter a name.').max(100, 'Use at most 100 characters.'),
  isPaid: z.boolean(),
  allowsHalfDay: z.boolean(),
  countsNonWorkingDays: z.boolean(),
  allowNegativeBalance: z.boolean(),
};
const policyFields = {
  entitlementDays: days('the entitlement').pipe(z.number().min(0).max(366)),
  accrualCycle: z.enum(ACCRUAL_CYCLES),
  maxBalance: days('the maximum').pipe(z.number().min(0).max(999)).nullable().optional(),
  carryForwardMax: days('the carry-forward').pipe(z.number().min(0).max(999)).nullable().optional(),
  isPaidOverride: z.boolean().nullable().optional(),
  minServiceDays: z.number().int().min(0).max(3650).nullable().optional(),
  effectiveFrom: date,
  effectiveTo: date.nullable().optional(),
};

const entityQuery = { query: z.object({ entityId: id, status: z.enum(['ACTIVE', 'INACTIVE']).optional() }) };
const balancesQuery = { query: z.object({ entityId: id, year, employeeId: id.optional() }) };
const ledgerQuery = { query: z.object({ entityId: id, year, employeeId: id, leaveTypeId: id }) };

/** Stage 8A routes: leave types, policies, balances and the ledger. */
export function createLeaveRouter() {
  const router = Router();
  const v = (req) => req.validated;
  const manage = requirePermission('leave_setup.view', 'leave_setup.manage');
  const adjust = requirePermission('leave_balances.view_team', 'leave_balances.adjust');

  router.get(
    '/leave/types',
    requireAnyPermission('leave_setup.view', 'leave_requests.apply'),
    validate(entityQuery),
    async (req, res) => {
      sendSuccess(res, { data: await setup.listTypes(req.auth, v(req).query) });
    },
  );
  router.post(
    '/leave/types',
    manage,
    validate({
      body: z
        .object({ entityId: id, ...typeFields })
        .partial({ isPaid: true, allowsHalfDay: true, countsNonWorkingDays: true, allowNegativeBalance: true })
        .strict(),
    }),
    async (req, res) => {
      const data = await setup.createType(req.auth, v(req).body, req);
      sendSuccess(res, { status: 201, data, message: 'Leave type created.' });
    },
  );
  router.patch(
    '/leave/types/:id',
    manage,
    validate({
      params: z.object({ id }),
      body: z
        .object({ ...typeFields, status: z.enum(['ACTIVE', 'INACTIVE']) })
        .partial()
        .strict(),
    }),
    async (req, res) => {
      const data = await setup.updateType(req.auth, v(req).params.id, v(req).body, req);
      sendSuccess(res, { data, message: 'Leave type saved.' });
    },
  );

  router.get('/leave/policies', requirePermission('leave_setup.view'), validate(entityQuery), async (req, res) => {
    sendSuccess(res, { data: await setup.listPolicies(req.auth, v(req).query) });
  });
  router.post(
    '/leave/policies',
    manage,
    validate({
      body: z.object({ leaveTypeId: id, employeeId: id.nullable().optional().default(null), ...policyFields }).strict(),
    }),
    async (req, res) => {
      const data = await setup.createPolicy(req.auth, v(req).body, req);
      sendSuccess(res, { status: 201, data, message: 'Leave policy created.' });
    },
  );
  router.patch(
    '/leave/policies/:id',
    manage,
    validate({
      params: z.object({ id }),
      body: z
        .object({ ...policyFields, status: z.enum(['ACTIVE', 'INACTIVE']) })
        .partial()
        .strict(),
    }),
    async (req, res) => {
      const data = await setup.updatePolicy(req.auth, v(req).params.id, v(req).body, req);
      sendSuccess(res, { data, message: 'Leave policy saved.' });
    },
  );

  router.get(
    '/leave/balances',
    requireAnyPermission('leave_balances.view_own', 'leave_balances.view_team'),
    validate(balancesQuery),
    async (req, res) => {
      sendSuccess(res, { data: await balances.getBalances(req.auth, v(req).query) });
    },
  );
  router.get(
    '/leave/balances/team',
    requirePermission('leave_balances.view_team'),
    validate({ query: z.object({ entityId: id, year }) }),
    async (req, res) => {
      sendSuccess(res, { data: await balances.getTeamBalances(req.auth, v(req).query) });
    },
  );
  router.get(
    '/leave/ledger',
    requireAnyPermission('leave_balances.view_own', 'leave_balances.view_team'),
    validate(ledgerQuery),
    async (req, res) => {
      sendSuccess(res, { data: await balances.getLedger(req.auth, v(req).query) });
    },
  );
  router.post(
    '/leave/balances/opening',
    adjust,
    validate({
      body: z
        .object({
          leaveTypeId: id,
          employeeId: id,
          year,
          units: days('the days').pipe(z.number().min(0).max(999)),
          reason,
        })
        .strict(),
    }),
    async (req, res) => {
      const data = await balances.setOpening(req.auth, v(req).body, req);
      sendSuccess(res, { status: 201, data, message: 'Opening balance saved.' });
    },
  );
  router.post(
    '/leave/balances/adjust',
    adjust,
    validate({
      body: z
        .object({
          leaveTypeId: id,
          employeeId: id,
          date,
          units: days('the days')
            .pipe(z.number().min(-999).max(999))
            .refine((n) => n !== 0, 'Enter a number of days other than 0.'),
          reason,
        })
        .strict(),
    }),
    async (req, res) => {
      const data = await balances.adjust(req.auth, v(req).body, req);
      sendSuccess(res, { data, message: 'Balance adjusted.' });
    },
  );

  // Credits and year end (8B, rows 114, 115).
  router.post(
    '/leave/credits/run',
    adjust,
    validate({
      body: z
        .object({
          entityId: id,
          period: z.string().regex(/^\d{4}(-(0[1-9]|1[0-2]))?$/, 'Use YYYY (yearly credits) or YYYY-MM (monthly).'),
        })
        .strict(),
    }),
    async (req, res) => {
      const data = await credits.runCredits(req.auth, v(req).body, req);
      sendSuccess(res, {
        data,
        message: `${data.credited} credit(s) posted (${data.days} days)${data.alreadyDone ? `, ${data.alreadyDone} already done` : ''}.`,
      });
    },
  );
  router.post(
    '/leave/credits/year-end',
    adjust,
    validate({ body: z.object({ entityId: id, year }).strict() }),
    async (req, res) => {
      const data = await credits.runYearEnd(req.auth, v(req).body, req);
      sendSuccess(res, {
        data,
        message: `Year end ${data.year}: ${data.carriedDays} day(s) carried, ${data.expiredDays} expired${data.alreadyDone ? `, ${data.alreadyDone} already done` : ''}.`,
      });
    },
  );
  // Enhancement stage 3 — Annual Paid Leave: preview, entity-wide allocation, one person's entitlement.
  const annualManage = requirePermission('leave_balances.view_team', 'leave_balances.adjust', 'leave_setup.manage');
  router.get(
    '/leave/annual',
    annualManage,
    validate({ query: z.object({ entityId: id, year }).strict() }),
    async (req, res) => {
      sendSuccess(res, { data: await annual.previewAllocation(req.auth, v(req).query) });
    },
  );
  router.post(
    '/leave/annual/allocate',
    annualManage,
    validate({ body: z.object({ entityId: id, year, confirm: z.boolean().optional() }).strict() }),
    async (req, res) => {
      const data = await annual.allocate(req.auth, v(req).body, req);
      sendSuccess(res, {
        data,
        message: data.applied
          ? `Annual Paid Leave allocated: ${data.result.credited} credit(s), ${data.result.days} day(s)${data.result.alreadyDone ? `; ${data.result.alreadyDone} already had it` : ''}.`
          : 'Preview only. Confirm to allocate.',
      });
    },
  );
  router.post(
    '/leave/annual/entitlement',
    annualManage,
    validate({
      body: z
        .object({
          entityId: id,
          year,
          employeeId: id,
          entitlementDays: days('the days').pipe(z.number().min(0).max(366)),
          reason,
          confirm: z.boolean().optional(),
        })
        .strict(),
    }),
    async (req, res) => {
      const data = await annual.setEntitlement(req.auth, v(req).body, req);
      sendSuccess(res, { data, message: data.applied ? 'Entitlement saved.' : 'Preview only. Confirm to save.' });
    },
  );

  router.get('/leave/credits/settings', adjust, async (req, res) => {
    sendSuccess(res, { data: await credits.getCreditSettings() });
  });
  router.put(
    '/leave/credits/settings',
    adjust,
    validate({ body: z.object({ autoEnabled: z.boolean() }).strict() }),
    async (req, res) => {
      await credits.setAuto(v(req).body.autoEnabled, req);
      sendSuccess(res, {
        data: await credits.getCreditSettings(),
        message: v(req).body.autoEnabled ? 'Automatic credits switched on.' : 'Automatic credits switched off.',
      });
    },
  );

  return router;
}
