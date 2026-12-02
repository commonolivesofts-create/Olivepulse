import { Router } from 'express';
import { z } from 'zod';
import { requirePermission } from '../../middleware/authenticate.js';
import { requireRecentAuth } from '../../middleware/requireRecentAuth.js';
import { User, UserMfa } from '../../database/models/index.js';
import { AppError } from '../../utils/AppError.js';
import { removeFor } from '../auth/mfa.service.js';
import { validate } from '../../middleware/validate.js';
import { sendSuccess } from '../../utils/response.js';
import * as service from './employees.service.js';
import {
  createSchema,
  idParams,
  listSchema,
  managerSchema,
  optionsSchema,
  reportsPolicySchema,
  statusSchema,
  updateSchema,
  workspaceSchema,
} from './employees.validators.js';

/**
 * /employees routes. Each route checks a permission here; the service then limits
 * which employees the caller can see or change (data scope).
 */
export function createEmployeesRouter() {
  const router = Router();
  const v = (req) => req.validated;

  router.get('/employees', requirePermission('employees.view'), validate(listSchema), async (req, res) => {
    const { items, meta } = await service.listEmployees(req.auth, v(req).query);
    sendSuccess(res, { data: items, meta });
  });

  router.get('/employees/summary', requirePermission('employees.view'), validate(workspaceSchema), async (req, res) => {
    sendSuccess(res, { data: await service.getSummary(req.auth, v(req).query) });
  });

  router.get('/employees/options', requirePermission('employees.view'), validate(optionsSchema), async (req, res) => {
    sendSuccess(res, { data: await service.getEmployeeOptions(req.auth, v(req).query) });
  });

  router.get('/employees/form-options', requirePermission('employees.create'), async (req, res) => {
    sendSuccess(res, { data: await service.getFormOptions(req.auth) });
  });

  router.get(
    '/employees/tree',
    requirePermission('employees.view_tree'),
    validate(workspaceSchema),
    async (req, res) => {
      sendSuccess(res, { data: await service.getReportingTree(req.auth, v(req).query) });
    },
  );

  router.get('/employees/:id', requirePermission('employees.view'), validate(idParams), async (req, res) => {
    sendSuccess(res, { data: await service.getEmployee(req.auth, v(req).params.id) });
  });

  router.get(
    '/employees/:id/reports-policy',
    requirePermission('employees.view'),
    validate(idParams),
    async (req, res) => {
      sendSuccess(res, { data: await service.getReportsPolicy(req.auth, v(req).params.id) });
    },
  );

  router.post('/employees', requirePermission('employees.create'), validate(createSchema), async (req, res) => {
    const { employee, invitation } = await service.createEmployee(req.auth, v(req).body, req);
    sendSuccess(res, {
      status: 201,
      data: { ...employee, invitation },
      message: invitation.sent
        ? `Employee created. An invitation was sent to ${employee.email}.`
        : 'Employee created, but the invitation email could not be sent. Use "Resend invitation" to try again.',
    });
  });

  router.patch('/employees/:id', requirePermission('employees.update'), validate(updateSchema), async (req, res) => {
    const data = await service.updateEmployee(req.auth, v(req).params.id, v(req).body, req);
    sendSuccess(res, { data, message: 'Employee saved.' });
  });

  router.patch(
    '/employees/:id/manager',
    requirePermission('employees.change_manager'),
    validate(managerSchema),
    async (req, res) => {
      const data = await service.changeManager(req.auth, v(req).params.id, v(req).body.managerEmployeeId, req);
      sendSuccess(res, { data, message: 'Manager changed.' });
    },
  );

  router.patch(
    '/employees/:id/status',
    requirePermission('employees.change_status'),
    validate(statusSchema),
    async (req, res) => {
      const data = await service.changeStatus(req.auth, v(req).params.id, v(req).body, req);
      sendSuccess(res, {
        data,
        message: data.status === 'ACTIVE' ? 'Employee reactivated.' : 'Employee deactivated and signed out.',
      });
    },
  );

  router.patch(
    '/employees/:id/reports-policy',
    requirePermission('employees.set_report_policy'),
    validate(reportsPolicySchema),
    async (req, res) => {
      const data = await service.setReportsPolicy(
        req.auth,
        v(req).params.id,
        v(req).body.dailyRequirementOverride,
        req,
      );
      sendSuccess(res, { data, message: 'Daily report requirement saved.' });
    },
  );

  // ---------- Someone else's two-step sign-in (5D-1, Admin only, users.reset_mfa) ----------
  const mfaUser = async (req) => {
    const user = await User.findOne({ where: { employeeId: v(req).params.id }, attributes: ['id', 'employeeId'] });
    if (!user) throw new AppError(404, 'NOT_FOUND', 'Employee not found.');
    return user;
  };

  router.get('/employees/:id/mfa', requirePermission('users.reset_mfa'), validate(idParams), async (req, res) => {
    const row = await UserMfa.findByPk((await mfaUser(req)).id, { attributes: ['enabledAt'] });
    sendSuccess(res, { data: { enabled: Boolean(row?.enabledAt), enabledAt: row?.enabledAt ?? null } });
  });

  router.delete(
    '/employees/:id/mfa',
    requirePermission('users.reset_mfa'),
    requireRecentAuth,
    validate({
      ...idParams,
      body: z
        .object({ reason: z.string().trim().max(500).optional() })
        .strict()
        .default({}),
    }),
    async (req, res) => {
      const user = await mfaUser(req);
      // Your own is turned off with a code under My account; this is for someone who lost theirs.
      if (Number(user.id) === Number(req.auth.user.id)) {
        throw new AppError(400, 'NOT_FOR_YOURSELF', 'Turn off your own two-step sign-in under My account.');
      }
      const removed = await removeFor(user.id, { auth: req.auth, req, reason: v(req).body?.reason });
      sendSuccess(res, {
        data: { removed },
        message: removed
          ? 'Two-step sign-in removed. They were told by email.'
          : 'This person does not use two-step sign-in.',
      });
    },
  );

  router.post(
    '/employees/:id/resend-invite',
    requirePermission('employees.resend_invite'),
    validate(idParams),
    async (req, res) => {
      const invitation = await service.resendInvitation(req.auth, v(req).params.id, req);
      sendSuccess(res, {
        data: invitation,
        message: invitation.sent ? 'A new invitation was sent.' : 'The invitation email could not be sent.',
      });
    },
  );

  return router;
}
