import { Router } from 'express';
import { z } from 'zod';
import { sequelize, Employee, User, Role } from '../../database/models/index.js';
import { requireAuth, requirePermission } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import { recordAudit, auditContext } from '../../services/audit.service.js';
import { sendSuccess } from '../../utils/response.js';

// Fields an employee may change about themselves (EMP-004). Everything else is Admin-managed.
const SAFE_FIELDS = ['displayName', 'phone'];

const updateProfileSchema = {
  body: z
    .object({
      displayName: z.string().trim().min(1, 'Enter a display name.').max(150, 'Use at most 150 characters.'),
      phone: z
        .string()
        .trim()
        .max(30, 'Use at most 30 characters.')
        .regex(/^[0-9+()\-.\s]*$/, 'Use only digits, spaces and + ( ) - .')
        .transform((value) => (value === '' ? null : value))
        .nullable(),
    })
    .partial()
    .strict(),
};

async function loadProfile(userId) {
  const user = await User.findByPk(userId, {
    include: [
      {
        model: Employee,
        as: 'employee',
        include: [{ model: Employee, as: 'manager', attributes: ['id', 'displayName'] }],
      },
      { model: Role, as: 'roles', through: { attributes: [] } },
    ],
  });
  const { employee } = user;
  return {
    employeeCode: employee.employeeCode,
    firstName: employee.firstName,
    lastName: employee.lastName,
    displayName: employee.displayName,
    phone: employee.phone,
    jobTitle: employee.jobTitle,
    hiredOn: employee.hiredOn,
    email: user.email,
    role: user.roles[0] ? { code: user.roles[0].code, name: user.roles[0].name } : null,
    manager: employee.manager ? { id: Number(employee.manager.id), displayName: employee.manager.displayName } : null,
    editableFields: SAFE_FIELDS,
  };
}

async function getProfile(req, res) {
  return sendSuccess(res, { data: await loadProfile(req.auth.user.id) });
}

async function updateProfile(req, res) {
  const changes = req.validated.body;
  const employee = await Employee.findByPk(req.auth.employee.id);
  const oldValue = Object.fromEntries(Object.keys(changes).map((key) => [key, employee[key]]));

  await sequelize.transaction(async (transaction) => {
    await employee.update(changes, { transaction });
    await recordAudit(
      {
        ...auditContext(req),
        action: 'PROFILE_UPDATED',
        resourceType: 'employee',
        resourceId: employee.id,
        oldValue,
        newValue: changes,
      },
      transaction,
    );
  });

  return sendSuccess(res, { data: await loadProfile(req.auth.user.id), message: 'Profile saved.' });
}

/** Routes for the signed-in user's own profile: /me/profile. */
export function createProfileRouter() {
  const router = Router();
  router.get('/me/profile', requireAuth, getProfile);
  router.patch('/me/profile', requirePermission('profile.update_own'), validate(updateProfileSchema), updateProfile);
  return router;
}
