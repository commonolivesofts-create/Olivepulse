import { QueryTypes } from 'sequelize';
import { sequelize } from '../../database/models/index.js';
import { AppError } from '../../utils/AppError.js';
import { getSelfAndDescendantIds } from '../../services/scope.service.js';

/** Roles allowed to be someone's reporting manager (decision D-17). */
export const MANAGER_ROLES = ['ADMIN', 'MANAGER'];

const LOCK_NAME = 'olivepulse_reporting_tree';
const LOCK_WAIT_SECONDS = 10;

/**
 * Runs fn(transaction) while holding a database-wide lock on the reporting tree.
 * Two simultaneous manager changes (A→B and B→A) could otherwise create a loop.
 * GET_LOCK works the same on MariaDB and MySQL 8.
 */
export function withHierarchyLock(fn) {
  return sequelize.transaction(async (transaction) => {
    const [{ acquired }] = await sequelize.query('SELECT GET_LOCK(:name, :wait) AS acquired', {
      replacements: { name: LOCK_NAME, wait: LOCK_WAIT_SECONDS },
      type: QueryTypes.SELECT,
      transaction,
    });
    if (Number(acquired) !== 1) {
      throw new AppError(503, 'BUSY', 'Another change to the reporting tree is in progress. Please try again.');
    }
    try {
      return await fn(transaction);
    } finally {
      await sequelize.query('SELECT RELEASE_LOCK(:name)', { replacements: { name: LOCK_NAME }, transaction });
    }
  });
}

/** Role code (ADMIN / MANAGER / EMPLOYEE) of an employee's login, or null. */
export async function getRoleCode(employeeId, { transaction } = {}) {
  const [row] = await sequelize.query(
    `SELECT r.code FROM users u
     JOIN user_roles ur ON ur.user_id = u.id
     JOIN roles r ON r.id = ur.role_id
     WHERE u.employee_id = :employeeId
     LIMIT 1`,
    { replacements: { employeeId }, type: QueryTypes.SELECT, transaction },
  );
  return row?.code ?? null;
}

const managerError = (message, field = 'managerEmployeeId') =>
  new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', [{ field, message }]);

/**
 * Checks that `managerId` may become the manager of `employeeId` (decision D-17, ACC-04):
 * the manager exists, is active, has the Manager or Admin role, is not the employee,
 * and is not one of the employee's own direct or indirect reports (that would create a loop).
 * Pass employeeId = null for a brand-new employee.
 * @returns {Promise<{ id: number, displayName: string }>}
 */
export async function assertValidManager(managerId, employeeId, { transaction, field } = {}) {
  const [manager] = await sequelize.query(
    `SELECT e.id, e.display_name AS displayName, e.status, r.code AS roleCode
     FROM employees e
     LEFT JOIN users u ON u.employee_id = e.id
     LEFT JOIN user_roles ur ON ur.user_id = u.id
     LEFT JOIN roles r ON r.id = ur.role_id
     WHERE e.id = :managerId
     LIMIT 1`,
    { replacements: { managerId }, type: QueryTypes.SELECT, transaction },
  );

  if (!manager) throw managerError('Choose an existing employee.', field);
  if (manager.status !== 'ACTIVE') throw managerError('This person is inactive and cannot be a manager.', field);
  if (!MANAGER_ROLES.includes(manager.roleCode)) {
    throw managerError('Only people with the Manager or Admin role can be a reporting manager.', field);
  }
  if (employeeId != null) {
    if (Number(managerId) === Number(employeeId)) throw managerError('An employee cannot be their own manager.', field);
    const descendants = await getSelfAndDescendantIds(employeeId, { transaction });
    if (descendants.includes(Number(managerId))) {
      throw managerError(
        'This person reports to this employee (directly or indirectly), so they cannot be their manager.',
        field,
      );
    }
  }
  return { id: Number(manager.id), displayName: manager.displayName };
}

/** Number of active people (with Admin role) who can still sign in or activate. */
export async function countUsableAdmins({ transaction } = {}) {
  const [row] = await sequelize.query(
    `SELECT COUNT(*) AS total FROM users u
     JOIN employees e ON e.id = u.employee_id AND e.status = 'ACTIVE'
     JOIN user_roles ur ON ur.user_id = u.id
     JOIN roles r ON r.id = ur.role_id AND r.code = 'ADMIN'
     WHERE u.status IN ('ACTIVE', 'INVITED')`,
    { type: QueryTypes.SELECT, transaction },
  );
  return Number(row.total);
}
