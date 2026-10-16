import { QueryTypes } from 'sequelize';
import {
  sequelize,
  AccessModule,
  Resource,
  Permission,
  Role,
  RolePermission,
  UserRole,
} from '../../database/models/index.js';
import { GRANTABLE, PROTECTED_ADMIN_PERMISSIONS } from '../../database/accessCatalog.js';
import { AppError } from '../../utils/AppError.js';
import { recordAudit } from '../../services/audit.service.js';
import { getEmployeeScope, isInScope } from '../../services/scope.service.js';
import { countUsableAdmins, getRoleCode } from '../employees/hierarchy.service.js';
import { loadEmployee } from '../employees/employees.repository.js';

const keyOf = (resourceCode, actionCode) => `${resourceCode}.${actionCode}`;

/** Every permission key with its id, e.g. Map('employees.view' → 4). */
async function permissionIdsByKey({ transaction } = {}) {
  const rows = await sequelize.query(
    `SELECT p.id, CONCAT(r.code, '.', p.action_code) AS permission_key
     FROM permissions p JOIN resources r ON r.id = p.resource_id`,
    { type: QueryTypes.SELECT, transaction },
  );
  return new Map(rows.map((row) => [row.permission_key, Number(row.id)]));
}

/** Permission keys granted to each role: Map(roleId → Set(keys)). */
async function grantsByRole({ transaction } = {}) {
  const rows = await sequelize.query(
    `SELECT rp.role_id, CONCAT(r.code, '.', p.action_code) AS permission_key
     FROM role_permissions rp
     JOIN permissions p ON p.id = rp.permission_id
     JOIN resources r ON r.id = p.resource_id`,
    { type: QueryTypes.SELECT, transaction },
  );
  const map = new Map();
  for (const row of rows) {
    const id = Number(row.role_id);
    if (!map.has(id)) map.set(id, new Set());
    map.get(id).add(row.permission_key);
  }
  return map;
}

/** Which keys the matrix may change for a role. ADMIN: everything except the protected keys. */
function editableKeys(roleCode, allKeys) {
  if (roleCode === 'ADMIN') return allKeys.filter((key) => !PROTECTED_ADMIN_PERMISSIONS.includes(key));
  return GRANTABLE[roleCode] ?? [];
}

export async function listRoles() {
  const [roles, grants, userCounts] = await Promise.all([
    Role.findAll({ order: [['id', 'ASC']] }),
    grantsByRole(),
    sequelize.query('SELECT role_id, COUNT(*) AS users FROM user_roles GROUP BY role_id', { type: QueryTypes.SELECT }),
  ]);
  const usersByRole = new Map(userCounts.map((row) => [Number(row.role_id), Number(row.users)]));
  return roles.map((role) => ({
    id: Number(role.id),
    code: role.code,
    name: role.name,
    dataScope: role.dataScope,
    permissionCount: grants.get(Number(role.id))?.size ?? 0,
    userCount: usersByRole.get(Number(role.id)) ?? 0,
  }));
}

/** Modules → resources → permissions, in catalog order. */
export async function listResources() {
  const modules = await AccessModule.findAll({
    where: { active: true },
    include: [
      {
        model: Resource,
        as: 'resources',
        where: { active: true },
        required: false,
        include: [{ model: Permission, as: 'permissions' }],
      },
    ],
    order: [
      ['sortOrder', 'ASC'],
      [{ model: Resource, as: 'resources' }, 'id', 'ASC'],
      [{ model: Resource, as: 'resources' }, { model: Permission, as: 'permissions' }, 'id', 'ASC'],
    ],
  });
  return modules.map((module) => ({
    code: module.code,
    title: module.title,
    resources: module.resources.map((resource) => ({
      code: resource.code,
      label: resource.label,
      type: resource.type,
      permissions: resource.permissions.map((permission) => ({
        key: keyOf(resource.code, permission.actionCode),
        actionCode: permission.actionCode,
        description: permission.description,
      })),
    })),
  }));
}

/** Everything the permission matrix screen needs, including which cells may change. */
export async function getPermissionMatrix() {
  const [roles, modules, grants] = await Promise.all([listRoles(), listResources(), grantsByRole()]);
  const allKeys = modules.flatMap((m) => m.resources.flatMap((r) => r.permissions.map((p) => p.key)));
  return {
    roles: roles.map((role) => ({
      ...role,
      permissionKeys: [...(grants.get(role.id) ?? [])].sort(),
      editableKeys: editableKeys(role.code, allKeys),
    })),
    modules,
  };
}

/**
 * Replaces a role's permissions (Section 3.2). Only "editable" keys may change; the rest must stay as they are.
 * Old and new values are audited (AUTH-003). Takes effect on the role's next request.
 */
export async function setRolePermissions(auth, roleId, permissionKeys, req) {
  const role = await Role.findByPk(roleId);
  if (!role) throw new AppError(404, 'NOT_FOUND', 'Role not found.');
  if (role.code === 'ADMIN' && auth.role.code !== 'ADMIN') {
    throw new AppError(403, 'FORBIDDEN', 'Only an Admin can change Admin permissions.');
  }

  return sequelize.transaction(async (transaction) => {
    const ids = await permissionIdsByKey({ transaction });
    const unknown = permissionKeys.filter((key) => !ids.has(key));
    if (unknown.length > 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Some permissions do not exist.', [
        { field: 'permissionKeys', message: `Unknown: ${unknown.join(', ')}` },
      ]);
    }

    const current = (await grantsByRole({ transaction })).get(Number(role.id)) ?? new Set();
    const wanted = new Set(permissionKeys);
    const editable = new Set(editableKeys(role.code, [...ids.keys()]));
    const added = [...wanted].filter((key) => !current.has(key)).sort();
    const removed = [...current].filter((key) => !wanted.has(key)).sort();
    const notAllowed = [...added, ...removed].filter((key) => !editable.has(key));
    if (notAllowed.length > 0) {
      throw new AppError(400, 'PERMISSION_LOCKED', 'Some of these permissions cannot be changed for this role.', [
        { field: 'permissionKeys', message: notAllowed.join(', ') },
      ]);
    }
    if (added.length === 0 && removed.length === 0) return { added, removed };

    if (removed.length > 0) {
      await RolePermission.destroy({
        where: { roleId: role.id, permissionId: removed.map((key) => ids.get(key)) },
        transaction,
      });
    }
    if (added.length > 0) {
      await RolePermission.bulkCreate(
        added.map((key) => ({ roleId: role.id, permissionId: ids.get(key) })),
        { transaction },
      );
    }
    await recordAudit(
      {
        actorUserId: auth.user.id,
        requestId: req.id,
        action: 'ROLE_PERMISSIONS_CHANGED',
        resourceType: 'role',
        resourceId: role.id,
        newValue: { role: role.code, added, removed },
      },
      transaction,
    );
    return { added, removed };
  });
}

/**
 * Changes an employee's role (one role per user, D-16). Guards against lock-out and escalation:
 * not your own role, not the last Admin, only Admins give the Admin role,
 * and someone with direct reports cannot become an Employee (D-17).
 */
export async function changeEmployeeRole(auth, employeeId, roleCode, req) {
  const scope = await getEmployeeScope(auth);
  const employee = isInScope(scope, employeeId) ? await loadEmployee(employeeId) : null;
  if (!employee) throw new AppError(404, 'NOT_FOUND', 'Employee not found.');

  if (Number(employee.id) === Number(auth.employee.id)) {
    throw new AppError(400, 'CANNOT_CHANGE_OWN_ROLE', 'You cannot change your own role. Ask another Admin.');
  }
  const newRole = await Role.findOne({ where: { code: roleCode } });
  if (!newRole)
    throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', [
      { field: 'roleCode', message: 'Choose a valid role.' },
    ]);
  const oldCode = await getRoleCode(employee.id);
  if (oldCode === roleCode) return { oldRole: oldCode, newRole: roleCode };

  const involvesAdmin = roleCode === 'ADMIN' || oldCode === 'ADMIN';
  if (involvesAdmin && auth.role.code !== 'ADMIN') {
    throw new AppError(403, 'FORBIDDEN', 'Only an Admin can give or remove the Admin role.');
  }

  return sequelize.transaction(async (transaction) => {
    if (oldCode === 'ADMIN' && (await countUsableAdmins({ transaction })) <= 1) {
      throw new AppError(400, 'LAST_ADMIN', 'This is the last Admin. Give another person the Admin role first.');
    }
    if (roleCode === 'EMPLOYEE') {
      const [{ reports }] = await sequelize.query(
        'SELECT COUNT(*) AS reports FROM employees WHERE manager_employee_id = :id',
        { replacements: { id: employee.id }, type: QueryTypes.SELECT, transaction },
      );
      if (Number(reports) > 0) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', [
          {
            field: 'roleCode',
            message: `${employee.displayName} manages ${reports} ${Number(reports) === 1 ? 'person' : 'people'}. Move them to another manager first.`,
          },
        ]);
      }
    }

    await UserRole.destroy({ where: { userId: employee.user.id }, transaction });
    await UserRole.create({ userId: employee.user.id, roleId: newRole.id }, { transaction });
    await recordAudit(
      {
        actorUserId: auth.user.id,
        requestId: req.id,
        action: 'ROLE_CHANGED',
        resourceType: 'employee',
        resourceId: employee.id,
        oldValue: { role: oldCode },
        newValue: { role: roleCode },
      },
      transaction,
    );
    return { oldRole: oldCode, newRole: roleCode };
  });
}
