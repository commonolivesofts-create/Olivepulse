import { QueryTypes } from 'sequelize';
import { sequelize } from '../database/models/index.js';

// Safety net against corrupt data: the service layer already prevents reporting loops.
const MAX_TREE_DEPTH = 50;

/**
 * IDs of an employee and everyone below them in the reporting tree (direct and indirect reports).
 * Uses a recursive CTE, supported by MariaDB 10.2+ and MySQL 8.
 * @param {number|string} employeeId
 * @param {{ transaction?: import('sequelize').Transaction }} [options]
 * @returns {Promise<number[]>}
 */
export async function getSelfAndDescendantIds(employeeId, { transaction } = {}) {
  const rows = await sequelize.query(
    `WITH RECURSIVE tree (id, depth) AS (
       SELECT id, 0 FROM employees WHERE id = :employeeId
       UNION ALL
       SELECT e.id, tree.depth + 1
       FROM employees e
       JOIN tree ON e.manager_employee_id = tree.id
       WHERE tree.depth < :maxDepth
     )
     SELECT DISTINCT id FROM tree`,
    { replacements: { employeeId, maxDepth: MAX_TREE_DEPTH }, type: QueryTypes.SELECT, transaction },
  );
  return rows.map((row) => Number(row.id));
}

/**
 * Which employees the signed-in user may see, from their role's data scope.
 * @param {{ employee: { id: number }, role: { dataScope: string } }} auth  req.auth
 * @returns {Promise<{ all: true } | { all: false, employeeIds: number[] }>}
 */
export async function getEmployeeScope(auth) {
  switch (auth.role.dataScope) {
    case 'ALL':
      return { all: true };
    case 'SELF_AND_DESCENDANTS':
      return { all: false, employeeIds: await getSelfAndDescendantIds(auth.employee.id) };
    default:
      return { all: false, employeeIds: [Number(auth.employee.id)] };
  }
}

/** True when the given employee is inside the scope returned by getEmployeeScope. */
export function isInScope(scope, employeeId) {
  return scope.all || scope.employeeIds.includes(Number(employeeId));
}
