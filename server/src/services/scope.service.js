import { QueryTypes } from 'sequelize';
import { sequelize } from '../database/models/index.js';
import { HRMS_STAFF_ROLES } from '../database/accessCatalog.js';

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

// ---------- Task Operations people (product owner, 2026-12-02) ----------

const STAFF_ROLES_SQL = HRMS_STAFF_ROLES.map((code) => `'${code}'`).join(', ');

/** SQL: an entity assignment of `alias` that has not ended. */
const notEnded = (alias) => `(${alias}.effective_to IS NULL OR ${alias}.effective_to >= CURDATE())`;

/**
 * SQL: the employee works only for school entities. Their assignments that have not ended decide; someone whose
 * assignments have all ended (for example after leaving) is judged by all of their past assignments instead.
 */
const schoolOnlySql = (alias) => `(
  EXISTS (SELECT 1 FROM employee_entity_assignments soa WHERE soa.employee_id = ${alias}.id)
  AND NOT EXISTS (
    SELECT 1 FROM employee_entity_assignments sob JOIN entities sen ON sen.id = sob.entity_id
    WHERE sob.employee_id = ${alias}.id AND sen.entity_type <> 'SCHOOL'
      AND (${notEnded('sob')} OR NOT EXISTS (
        SELECT 1 FROM employee_entity_assignments soc WHERE soc.employee_id = ${alias}.id AND ${notEnded('soc')}))))`;

/**
 * SQL: the employee belongs to entity `:entityParam` — an assignment there that has not ended, or, for someone
 * who is inactive, any assignment there (so the Employees module still lists people who left).
 * @param {string} alias  the `employees` alias
 * @param {string} entityParam  the name of the replacement holding the entity id
 */
export function inEntitySql(alias, entityParam) {
  return `EXISTS (SELECT 1 FROM employee_entity_assignments iea
    WHERE iea.employee_id = ${alias}.id AND iea.entity_id = :${entityParam}
      AND (${alias}.status = 'INACTIVE' OR ${notEnded('iea')}))`;
}

/**
 * SQL condition (no replacements) that is true for a Task Operations person: Task Operations is for the company's
 * own staff, never for people who work only for a school entity (product owner, 2026-12-02). Admins always count;
 * HR / Payroll Admins never (they have no Tasks module, session.service.js); everyone else needs the Tasks module on
 * and at least one non-school entity, or no entity at all. Status is NOT checked here: lists add
 * `status = 'ACTIVE'` themselves, while task history still shows tasks of people who later became inactive.
 * Works on MariaDB 10.4 and MySQL 8 (plain EXISTS sub-queries, CURDATE()).
 * @param {string} [alias]  the alias of the `employees` table in the outer query
 */
export function taskPeopleSql(alias = 'e') {
  return `EXISTS (
    SELECT 1 FROM users tpu
    JOIN user_roles tpur ON tpur.user_id = tpu.id
    JOIN roles tpr ON tpr.id = tpur.role_id
    WHERE tpu.employee_id = ${alias}.id
      AND (tpr.code = 'ADMIN' OR (
        tpr.code NOT IN (${STAFF_ROLES_SQL})
        AND NOT EXISTS (SELECT 1 FROM employee_module_access tpm
                        WHERE tpm.employee_id = ${alias}.id AND tpm.tasks_enabled = 0)
        AND NOT ${schoolOnlySql(alias)})))`;
}

/** True when the employee works only for school entities (then they never get the Tasks module). */
export async function isSchoolOnly(employeeId, { transaction } = {}) {
  const [row] = await sequelize.query(
    `SELECT e.id FROM employees e WHERE e.id = :employeeId AND ${schoolOnlySql('e')}`,
    {
      replacements: { employeeId },
      type: QueryTypes.SELECT,
      transaction,
    },
  );
  return Boolean(row);
}

/** True when the employee is a Task Operations person (taskPeopleSql); status is not checked. */
export async function isTaskPerson(employeeId, { transaction } = {}) {
  const [row] = await sequelize.query(
    `SELECT e.id FROM employees e WHERE e.id = :employeeId AND ${taskPeopleSql('e')}`,
    {
      replacements: { employeeId },
      type: QueryTypes.SELECT,
      transaction,
    },
  );
  return Boolean(row);
}

/**
 * IDs of all Task Operations people (see taskPeopleSql).
 * @param {{ activeOnly?: boolean, transaction?: import('sequelize').Transaction }} [options]
 * @returns {Promise<number[]>}
 */
export async function getTaskPeopleIds({ activeOnly = false, transaction } = {}) {
  const rows = await sequelize.query(
    `SELECT e.id FROM employees e WHERE ${taskPeopleSql('e')}${activeOnly ? " AND e.status = 'ACTIVE'" : ''}`,
    { type: QueryTypes.SELECT, transaction },
  );
  return rows.map((row) => Number(row.id));
}

/**
 * The caller's employee scope limited to Task Operations people: what every Tasks, Projects, Daily updates and
 * task-report screen uses, so school-only people never appear there. Always a list (never `all`).
 * @returns {Promise<{ all: false, employeeIds: number[] }>}
 */
export async function getTaskScope(auth) {
  const [scope, taskPeople] = await Promise.all([getEmployeeScope(auth), getTaskPeopleIds()]);
  if (scope.all) return { all: false, employeeIds: taskPeople };
  const allowed = new Set(taskPeople);
  return { all: false, employeeIds: scope.employeeIds.filter((id) => allowed.has(id)) };
}
