import { Router } from 'express';
import { z } from 'zod';
import { requirePermission } from '../../middleware/authenticate.js';
import { requireRecentAuth } from '../../middleware/requireRecentAuth.js';
import { validate } from '../../middleware/validate.js';
import { sendSuccess } from '../../utils/response.js';
import * as service from './access.service.js';

const id = z.coerce.number().int().positive();

const rolePermissionsSchema = {
  params: z.object({ id }),
  body: z
    .object({ permissionKeys: z.array(z.string().regex(/^[a-z_]+\.[a-z_]+$/, 'Invalid permission key.')).max(500) })
    .strict(),
};

const roleChangeSchema = {
  params: z.object({ id }),
  body: z
    .object({
      roleCode: z.enum(['ADMIN', 'MANAGER', 'EMPLOYEE', 'HR_ADMIN', 'PAYROLL_ADMIN'], { message: 'Choose a role.' }),
    })
    .strict(),
};

/** Roles, resources and the permission matrix (Section 3.2), plus role changes. */
export function createAccessRouter() {
  const router = Router();

  router.get('/access/roles', requirePermission('access.view'), async (req, res) => {
    sendSuccess(res, { data: await service.listRoles() });
  });

  router.get('/access/resources', requirePermission('access.view'), async (req, res) => {
    sendSuccess(res, { data: await service.listResources() });
  });

  router.get('/access/permissions', requirePermission('access.view'), async (req, res) => {
    sendSuccess(res, { data: await service.getPermissionMatrix() });
  });

  router.patch(
    '/access/roles/:id/permissions',
    requirePermission('access.configure'),
    requireRecentAuth,
    validate(rolePermissionsSchema),
    async (req, res) => {
      const { params, body } = req.validated;
      const changes = await service.setRolePermissions(req.auth, params.id, body.permissionKeys, req);
      sendSuccess(res, { data: changes, message: 'Permissions saved.' });
    },
  );

  router.patch(
    '/employees/:id/role',
    requirePermission('users.change_role'),
    requireRecentAuth,
    validate(roleChangeSchema),
    async (req, res) => {
      const { params, body } = req.validated;
      const change = await service.changeEmployeeRole(req.auth, params.id, body.roleCode, req);
      sendSuccess(res, { data: change, message: 'Role changed.' });
    },
  );

  return router;
}
