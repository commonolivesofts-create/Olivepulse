import { Router } from 'express';
import { z } from 'zod';
import { requirePermission } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import { sendSuccess } from '../../utils/response.js';
import { isValidDate } from '../../utils/workTime.js';
import * as group from './group.service.js';

const id = z.coerce.number().int().positive();
const params = { params: z.object({ id }) };
const text = (max) =>
  z
    .string()
    .trim()
    .max(max, `Use at most ${max} characters.`)
    .transform((v) => v || null)
    .nullable()
    .optional();
/** An official reference: saved in capitals, checked against its usual format when one is known. */
const reference = (max, pattern, example) =>
  z
    .string()
    .trim()
    .toUpperCase()
    .max(max, `Use at most ${max} characters.`)
    .refine((v) => !v || !pattern || pattern.test(v), `Use the format ${example}.`)
    .transform((v) => v || null)
    .nullable()
    .optional();

/** Stage 11D routes: group profile, entity statutory profile and financial year, group overview. */
export function createGroupRouter() {
  const router = Router();
  const v = (req) => req.validated;

  router.get('/group/profile', requirePermission('entities.view'), async (req, res) => {
    sendSuccess(res, { data: await group.getGroupProfile() });
  });
  router.put(
    '/group/profile',
    requirePermission('entities.view', 'entities.manage'),
    validate({
      body: z
        .object({
          code: z
            .string()
            .trim()
            .toUpperCase()
            .min(1, 'Enter a code.')
            .max(20, 'Use at most 20 characters.')
            .regex(/^[A-Z0-9._-]+$/, 'Use letters, digits, dot, dash or underscore only.'),
          name: z.string().trim().min(1, 'Enter the group name.').max(150, 'Use at most 150 characters.'),
          address: text(500),
          email: z
            .string()
            .trim()
            .max(254)
            .email('Enter a valid email address.')
            .nullable()
            .optional()
            .or(z.literal('').transform(() => null)),
          phone: text(30),
          status: z.enum(['ACTIVE', 'INACTIVE']).default('ACTIVE'),
        })
        .strict(),
    }),
    async (req, res) => {
      const data = await group.saveGroupProfile(req.auth, v(req).body, req);
      sendSuccess(res, { data, message: 'Group profile saved.' });
    },
  );

  router.get('/group/overview', requirePermission('group_overview.view'), async (req, res) => {
    sendSuccess(res, { data: await group.getOverview(req.auth) });
  });

  router.get(
    '/entities/:id/statutory',
    requirePermission('entity_statutory.view'),
    validate(params),
    async (req, res) => {
      sendSuccess(res, { data: await group.getStatutory(req.auth, v(req).params.id) });
    },
  );
  router.put(
    '/entities/:id/statutory',
    requirePermission('entity_statutory.view', 'entity_statutory.manage'),
    validate({
      ...params,
      body: z
        .object({
          legalName: text(200),
          registeredAddress: text(500),
          jurisdiction: text(100),
          registrationNo: reference(50),
          pan: reference(10, /^[A-Z]{5}[0-9]{4}[A-Z]$/, 'ABCDE1234F'),
          tan: reference(10, /^[A-Z]{4}[0-9]{5}[A-Z]$/, 'ABCD12345E'),
          gstin: reference(15, /^[0-9]{2}[A-Z0-9]{13}$/, '27ABCDE1234F1Z5'),
          pfCode: reference(30),
          esiCode: reference(30),
          ptRegistration: reference(30),
        })
        .strict(),
    }),
    async (req, res) => {
      const data = await group.saveStatutory(req.auth, v(req).params.id, v(req).body, req);
      sendSuccess(res, { data, message: 'Statutory details saved.' });
    },
  );

  router.get(
    '/entities/:id/financial-years',
    requirePermission('entities.view'),
    validate(params),
    async (req, res) => {
      sendSuccess(res, { data: await group.getFinancialYears(req.auth, v(req).params.id) });
    },
  );
  router.post(
    '/entities/:id/financial-years',
    requirePermission('entities.view', 'entities.manage'),
    validate({
      ...params,
      body: z
        .object({
          startMonth: z.number({ message: 'Choose the first month.' }).int().min(1).max(12),
          effectiveFrom: z
            .string()
            .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD.')
            .refine(isValidDate, 'Enter a real date.'),
        })
        .strict(),
    }),
    async (req, res) => {
      const data = await group.addFinancialYear(req.auth, v(req).params.id, v(req).body, req);
      sendSuccess(res, { status: 201, data, message: 'Financial year saved.' });
    },
  );

  return router;
}
