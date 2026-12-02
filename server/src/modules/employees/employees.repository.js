import { QueryTypes } from 'sequelize';
import { sequelize, Employee, User, Role } from '../../database/models/index.js';
import { inEntitySql, taskPeopleSql } from '../../services/scope.service.js';

const SORT_COLUMNS = {
  name: 'e.display_name',
  code: 'e.employee_code',
  hiredOn: 'e.hired_on',
  createdAt: 'e.created_at',
};

const BASE_FROM = `FROM employees e
  JOIN users u ON u.employee_id = e.id
  LEFT JOIN user_roles ur ON ur.user_id = u.id
  LEFT JOIN roles r ON r.id = ur.role_id`;

/** Escapes % and _ so user input is matched literally in LIKE. */
const likePattern = (text) => `%${String(text).replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;

/**
 * Builds the WHERE clause shared by lists, counts, dropdowns and the tree,
 * so every one of them applies the same data scope (ACC-03).
 */
function buildWhere({ scope, q, status, role, managerId, account, noManager, managersOnly, workspace, entityId }) {
  const conditions = [];
  const replacements = {};

  if (!scope.all) {
    if (scope.employeeIds.length === 0) return { sql: 'WHERE 1 = 0', replacements };
    conditions.push('e.id IN (:scopeIds)');
    replacements.scopeIds = scope.employeeIds;
  }
  if (q) {
    conditions.push(
      '(e.display_name LIKE :q OR e.first_name LIKE :q OR e.last_name LIKE :q OR e.employee_code LIKE :q OR u.email LIKE :q)',
    );
    replacements.q = likePattern(q);
  }
  if (status) {
    conditions.push('e.status = :status');
    replacements.status = status;
  }
  if (role) {
    conditions.push('r.code = :role');
    replacements.role = role;
  }
  if (managersOnly) conditions.push("r.code IN ('ADMIN', 'MANAGER')");
  if (managerId) {
    conditions.push('e.manager_employee_id = :managerId');
    replacements.managerId = managerId;
  }
  if (account) {
    conditions.push('u.status = :account');
    replacements.account = account;
  }
  if (noManager) conditions.push('e.manager_employee_id IS NULL');
  // The workspace the list is opened from (product owner, 2026-12-02).
  if (workspace === 'tasks') conditions.push(taskPeopleSql('e'));
  if (entityId) {
    conditions.push(inEntitySql('e', 'entityId'));
    replacements.entityId = entityId;
  }

  return { sql: conditions.length ? `WHERE ${conditions.join(' AND ')}` : '', replacements };
}

/**
 * One page of employee IDs matching the filters, plus the total count.
 * Sorting always ends with e.id so pages are stable.
 */
export async function findEmployeePage(filters, { sort = 'name', order = 'asc', limit, offset }) {
  const where = buildWhere(filters);
  const direction = order === 'desc' ? 'DESC' : 'ASC';
  const orderBy = `${SORT_COLUMNS[sort] ?? SORT_COLUMNS.name} ${direction}, e.id ${direction}`;

  const [countRow] = await sequelize.query(`SELECT COUNT(*) AS total ${BASE_FROM} ${where.sql}`, {
    replacements: where.replacements,
    type: QueryTypes.SELECT,
  });
  const rows = await sequelize.query(
    `SELECT e.id ${BASE_FROM} ${where.sql} ORDER BY ${orderBy} LIMIT :limit OFFSET :offset`,
    { replacements: { ...where.replacements, limit, offset }, type: QueryTypes.SELECT },
  );
  return { ids: rows.map((row) => Number(row.id)), total: Number(countRow.total) };
}

/** Lightweight list for dropdowns (manager picker). Active employees only. */
// Up to 500 rows: the spec's baseline company size (10.2), so every person can be picked.
export function findEmployeeOptions({ scope, q, managersOnly, workspace, entityId, limit = 500 }) {
  const where = buildWhere({ scope, q, managersOnly, workspace, entityId, status: 'ACTIVE' });
  return sequelize.query(
    `SELECT e.id, e.display_name AS displayName, e.employee_code AS employeeCode, e.job_title AS jobTitle,
            r.code AS roleCode
     ${BASE_FROM} ${where.sql}
     ORDER BY e.display_name ASC, e.id ASC
     LIMIT :limit`,
    { replacements: { ...where.replacements, limit }, type: QueryTypes.SELECT },
  );
}

/** Flat list of every employee in scope, for building the reporting tree on the client. */
export function findTreeNodes({ scope, workspace, entityId }) {
  const where = buildWhere({ scope, workspace, entityId });
  return sequelize.query(
    `SELECT e.id, e.display_name AS displayName, e.employee_code AS employeeCode, e.job_title AS jobTitle,
            e.status, e.manager_employee_id AS managerId, r.code AS roleCode, u.status AS accountStatus
     ${BASE_FROM} ${where.sql}
     ORDER BY e.display_name ASC, e.id ASC`,
    { replacements: where.replacements, type: QueryTypes.SELECT },
  );
}

/** Counts for the home page, within scope. */
export async function countSummary({ scope, workspace, entityId }) {
  const where = buildWhere({ scope, workspace, entityId });
  const [row] = await sequelize.query(
    `SELECT
       COALESCE(SUM(e.status = 'ACTIVE'), 0) AS active,
       COALESCE(SUM(e.status = 'INACTIVE'), 0) AS inactive,
       COALESCE(SUM(e.status = 'ACTIVE' AND u.status = 'INVITED'), 0) AS awaitingActivation,
       COALESCE(SUM(e.status = 'ACTIVE' AND e.manager_employee_id IS NULL), 0) AS withoutManager
     ${BASE_FROM} ${where.sql}`,
    { replacements: where.replacements, type: QueryTypes.SELECT },
  );
  return Object.fromEntries(Object.entries(row).map(([key, value]) => [key, Number(value)]));
}

const EMPLOYEE_INCLUDES = [
  { model: User, as: 'user', include: [{ model: Role, as: 'roles', through: { attributes: [] } }] },
  { model: Employee, as: 'manager', attributes: ['id', 'displayName', 'employeeCode', 'status'] },
];

/** Loads employees with login, role and manager, in the order of `ids`. */
export async function loadEmployees(ids, { transaction } = {}) {
  if (ids.length === 0) return [];
  const rows = await Employee.findAll({ where: { id: ids }, include: EMPLOYEE_INCLUDES, transaction });
  const byId = new Map(rows.map((row) => [Number(row.id), row]));
  return ids.map((id) => byId.get(Number(id))).filter(Boolean);
}

export async function loadEmployee(id, { transaction, lock } = {}) {
  return Employee.findByPk(id, { include: EMPLOYEE_INCLUDES, transaction, lock });
}

/** Direct reports of an employee (all statuses), sorted by name. */
export function findDirectReports(employeeId, { transaction } = {}) {
  return Employee.findAll({
    where: { managerEmployeeId: employeeId },
    attributes: ['id', 'displayName', 'employeeCode', 'jobTitle', 'status'],
    order: [
      ['displayName', 'ASC'],
      ['id', 'ASC'],
    ],
    transaction,
  });
}

// ---- Presenters: what the API returns ----

const roleOf = (employee) => {
  const role = employee.user?.roles?.[0];
  return role ? { code: role.code, name: role.name } : null;
};

const managerOf = (employee) =>
  employee.manager
    ? {
        id: Number(employee.manager.id),
        displayName: employee.manager.displayName,
        employeeCode: employee.manager.employeeCode,
        status: employee.manager.status,
      }
    : null;

/** One row of the employee list. */
export function presentEmployeeRow(employee) {
  return {
    id: Number(employee.id),
    employeeCode: employee.employeeCode,
    displayName: employee.displayName,
    firstName: employee.firstName,
    lastName: employee.lastName,
    jobTitle: employee.jobTitle,
    status: employee.status,
    email: employee.user?.email ?? null,
    accountStatus: employee.user?.status ?? null,
    role: roleOf(employee),
    manager: managerOf(employee),
  };
}

/** Full employee record for the detail page. */
export function presentEmployeeDetail(employee, { directReports, reportingRequirement }) {
  return {
    ...presentEmployeeRow(employee),
    phone: employee.phone,
    hiredOn: employee.hiredOn,
    dailyRequirementOverride: employee.dailyRequirementOverride,
    reportingRequirement,
    account: employee.user
      ? {
          status: employee.user.status,
          lastLoginAt: employee.user.lastLoginAt,
          emailVerifiedAt: employee.user.emailVerifiedAt,
        }
      : null,
    directReports: directReports.map((report) => ({
      id: Number(report.id),
      displayName: report.displayName,
      employeeCode: report.employeeCode,
      jobTitle: report.jobTitle,
      status: report.status,
    })),
    createdAt: employee.createdAt,
    updatedAt: employee.updatedAt,
  };
}
