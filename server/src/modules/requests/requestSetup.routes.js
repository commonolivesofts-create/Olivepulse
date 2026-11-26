import { Router } from 'express';
import { z } from 'zod';
import { requireAnyPermission, requirePermission } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import { sendSuccess } from '../../utils/response.js';
import { isValidDate } from '../../utils/workTime.js';
import { APPROVER_KINDS } from '../../database/models/requests.js';
import * as setup from './requestSetup.service.js';

const id = z.coerce.number().int().positive();
const code = z
  .string()
  .trim()
  .min(1, 'Enter a code.')
  .max(20, 'Use at most 20 characters.')
  .regex(/^[A-Za-z0-9._-]+$/, 'Use letters, digits, dot, dash or underscore only.')
  .transform((v) => v.toUpperCase());
const name = z.string().trim().min(1, 'Enter a name.').max(100, 'Use at most 100 characters.');
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD.')
  .refine(isValidDate, 'Enter a real date.');

/** Stage 12A routes: request types, approval steps, delegation. */
export function createRequestSetupRouter() {
  const router = Router();
  const v = (req) => req.validated;
  const view = requirePermission('request_setup.view');
  const manage = requirePermission('request_setup.view', 'request_setup.manage');

  router.get(
    '/request-types',
    requireAnyPermission('request_setup.view', 'approval_delegations.manage_own'),
    validate({ query: z.object({ status: z.enum(['ACTIVE', 'INACTIVE']).optional() }).strict() }),
    async (req, res) => {
      sendSuccess(res, { data: await setup.listTypes(v(req).query) });
    },
  );
  router.post(
    '/request-types',
    manage,
    validate({ body: z.object({ code, name, needsAttachment: z.boolean().default(false) }).strict() }),
    async (req, res) => {
      const data = await setup.createType(v(req).body, req);
      sendSuccess(res, { status: 201, data, message: 'Request type added.' });
    },
  );
  router.patch(
    '/request-types/:id',
    manage,
    validate({
      params: z.object({ id }),
      body: z
        .object({
          code: code.optional(),
          name: name.optional(),
          needsAttachment: z.boolean().optional(),
          status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
        })
        .strict(),
    }),
    async (req, res) => {
      const data = await setup.updateType(v(req).params.id, v(req).body, req);
      sendSuccess(res, { data, message: 'Request type saved.' });
    },
  );

  router.get(
    '/approval-steps',
    view,
    validate({ query: z.object({ entityId: id, requestTypeId: id }).strict() }),
    async (req, res) => {
      sendSuccess(res, { data: await setup.getSteps(req.auth, v(req).query) });
    },
  );
  router.put(
    '/approval-steps',
    manage,
    validate({
      body: z
        .object({
          entityId: id,
          requestTypeId: id,
          steps: z.array(
            z
              .object({
                approverKind: z.enum(APPROVER_KINDS),
                approverRoleCode: z.string().trim().toUpperCase().nullable().optional(),
                approverEmployeeId: id.nullable().optional(),
              })
              .strict(),
          ),
        })
        .strict(),
    }),
    async (req, res) => {
      const data = await setup.saveSteps(req.auth, v(req).body, req);
      sendSuccess(res, { data, message: 'Approval steps saved.' });
    },
  );

  const delegate = requireAnyPermission('approval_delegations.manage_own', 'request_setup.manage');
  router.get(
    '/approval-delegations/candidates',
    requireAnyPermission('approval_delegations.manage_own', 'request_setup.view'),
    async (req, res) => {
      sendSuccess(res, { data: await setup.approverCandidates() });
    },
  );
  router.get('/approval-delegations', delegate, async (req, res) => {
    sendSuccess(res, { data: await setup.listDelegations(req.auth) });
  });
  router.post(
    '/approval-delegations',
    delegate,
    validate({
      body: z
        .object({
          delegatorEmployeeId: id.optional(),
          delegateEmployeeId: id,
          fromDate: date,
          toDate: date,
          requestTypeId: id.nullable().optional(),
          reason: z.string({ message: 'Give the reason.' }).trim().min(3, 'Give the reason.').max(500),
        })
        .strict(),
    }),
    async (req, res) => {
      const data = await setup.createDelegation(req.auth, v(req).body, req);
      sendSuccess(res, { status: 201, data, message: 'Delegation added.' });
    },
  );
  router.post(
    '/approval-delegations/:id/revoke',
    delegate,
    validate({ params: z.object({ id }) }),
    async (req, res) => {
      const data = await setup.revokeDelegation(req.auth, v(req).params.id, req);
      sendSuccess(res, { data, message: 'Delegation revoked.' });
    },
  );

  return router;
}
