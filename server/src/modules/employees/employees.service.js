import {
  sequelize,
  Employee,
  User,
  Role,
  UserRole,
  EmailVerificationToken,
  PasswordResetToken,
} from '../../database/models/index.js';
import { AppError } from '../../utils/AppError.js';
import { recordAudit } from '../../services/audit.service.js';
import { getEmployeeScope, isInScope } from '../../services/scope.service.js';
import { revokeAllSessions } from '../auth/session.service.js';
import { nextEmployeeCode } from './employeeCode.js';
import { assertValidManager, countUsableAdmins, getRoleCode, withHierarchyLock } from './hierarchy.service.js';
import { effectiveRequirement, getCompanyDailyReportingDefault } from './reportingPolicy.js';
import { issueInvitationToken, sendInvitation } from './invitation.service.js';
import {
  countSummary,
  findDirectReports,
  findEmployeeOptions,
  findEmployeePage,
  findTreeNodes,
  loadEmployee,
  loadEmployees,
  presentEmployeeDetail,
  presentEmployeeRow,
} from './employees.repository.js';

const notFound = () => new AppError(404, 'NOT_FOUND', 'Employee not found.');
const fieldError = (field, message, status = 400, code = 'VALIDATION_ERROR') =>
  new AppError(status, code, status === 409 ? 'This value is already in use.' : 'Some fields are not valid.', [
    { field, message },
  ]);

const isAdmin = (auth) => auth.role.code === 'ADMIN';
const audit = (req, entry, transaction) =>
  recordAudit({ actorUserId: req.auth.user.id, requestId: req.id, resourceType: 'employee', ...entry }, transaction);

/**
 * Loads an employee the caller is allowed to see. Out-of-scope and missing records
 * both give 404, so IDs of other teams cannot be discovered by guessing (AC-03).
 */
async function loadVisibleEmployee(auth, id, { transaction, lock } = {}) {
  const scope = await getEmployeeScope(auth);
  if (!isInScope(scope, id)) throw notFound();
  const employee = await loadEmployee(id, { transaction, lock });
  if (!employee) throw notFound();
  return { employee, scope };
}

async function buildDetail(employee, { transaction } = {}) {
  const [directReports, companyDefault] = await Promise.all([
    findDirectReports(employee.id, { transaction }),
    getCompanyDailyReportingDefault({ transaction }),
  ]);
  return presentEmployeeDetail(employee, {
    directReports,
    reportingRequirement: effectiveRequirement(employee.dailyRequirementOverride, companyDefault),
  });
}

// ---------- Reading ----------

export async function listEmployees(auth, query) {
  const scope = await getEmployeeScope(auth);
  const { page, limit, sort, order, status, ...filters } = query;
  const { ids, total } = await findEmployeePage(
    { scope, ...filters, status: status === 'ALL' ? undefined : status },
    { sort, order, limit, offset: (page - 1) * limit },
  );
  const employees = await loadEmployees(ids);
  return { items: employees.map(presentEmployeeRow), meta: { page, limit, total } };
}

export async function getEmployee(auth, id) {
  const { employee } = await loadVisibleEmployee(auth, id);
  return buildDetail(employee);
}

export async function getEmployeeOptions(auth, { q, managersOnly, workspace, entityId }) {
  const scope = await getEmployeeScope(auth);
  const rows = await findEmployeeOptions({ scope, q, managersOnly, workspace, entityId });
  return rows.map((row) => ({ ...row, id: Number(row.id) }));
}

/** Everyone in scope as a flat list; nodes whose manager is outside the scope become roots. */
export async function getReportingTree(auth, filters = {}) {
  const scope = await getEmployeeScope(auth);
  const nodes = await findTreeNodes({ scope, ...filters });
  const visible = new Set(nodes.map((node) => Number(node.id)));
  return nodes.map((node) => ({
    ...node,
    id: Number(node.id),
    managerId: node.managerId != null && visible.has(Number(node.managerId)) ? Number(node.managerId) : null,
  }));
}

/** Real numbers for the home page (decision D-11): counts in scope plus the caller's direct reports. */
export async function getSummary(auth, filters = {}) {
  const scope = await getEmployeeScope(auth);
  const [counts, directReports] = await Promise.all([
    countSummary({ scope, ...filters }),
    findDirectReports(auth.employee.id),
  ]);
  return {
    counts,
    directReports: directReports
      .filter((report) => report.status === 'ACTIVE')
      .map((report) => ({
        id: Number(report.id),
        displayName: report.displayName,
        employeeCode: report.employeeCode,
        jobTitle: report.jobTitle,
      })),
  };
}

export async function getReportsPolicy(auth, id) {
  const { employee } = await loadVisibleEmployee(auth, id);
  return effectiveRequirement(employee.dailyRequirementOverride, await getCompanyDailyReportingDefault());
}

/** Data the "New employee" form needs. */
export async function getFormOptions(auth) {
  const canChooseRole = auth.permissions.has('users.change_role');
  const roles = await Role.findAll({ order: [['id', 'ASC']] });
  return {
    nextEmployeeCode: await nextEmployeeCode(),
    roles: roles
      // Only Admins can create Admins (no role escalation).
      .filter((role) => (canChooseRole || role.code === 'EMPLOYEE') && (role.code !== 'ADMIN' || isAdmin(auth)))
      .map((role) => ({ code: role.code, name: role.name })),
    companyDailyReportingDefault: await getCompanyDailyReportingDefault(),
  };
}

// ---------- Creating ----------

/**
 * Creates employee + login + role + invitation in one transaction (EMP-001, AC-01),
 * then emails the activation link. No password is ever set or sent.
 */
export async function createEmployee(auth, input, req) {
  const { employee, user, token, expiresAt } = await sequelize.transaction(async (transaction) => {
    const created = await insertEmployee(auth, input, req, transaction);
    const invitation = await issueInvitationToken(created.user.id, { transaction });
    return { ...created, ...invitation };
  });

  const invitation = await sendInvitation({
    user,
    employee,
    token,
    expiresAt,
    actorUserId: auth.user.id,
    requestId: req.id,
  });
  return { employee: await buildDetail(await loadEmployee(employee.id)), invitation };
}

/**
 * Checks and creates employee + login (INVITED) + role inside the caller's transaction, without an invitation.
 * Used by createEmployee and by the Stage 11D import (the Admin sends the invitations afterwards).
 */
export async function insertEmployee(auth, input, req, transaction) {
  const roleCode = input.roleCode ?? 'EMPLOYEE';
  if (roleCode !== 'EMPLOYEE' && !auth.permissions.has('users.change_role')) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have permission to give this role.');
  }
  if (roleCode === 'ADMIN' && !isAdmin(auth)) {
    throw new AppError(403, 'FORBIDDEN', 'Only an Admin can create another Admin.');
  }
  const role = await Role.findOne({ where: { code: roleCode }, transaction });
  if (!role) throw fieldError('roleCode', 'Choose a valid role.');

  const managerId = input.managerEmployeeId ?? null;
  if (managerId == null && !isAdmin(auth)) throw fieldError('managerEmployeeId', 'Choose a reporting manager.');
  if (managerId != null) {
    await assertValidManager(managerId, null, { transaction });
    if (!isAdmin(auth)) {
      const scope = await getEmployeeScope(auth);
      if (!isInScope(scope, managerId)) throw fieldError('managerEmployeeId', 'Choose a manager from your team.');
    }
  }

  const email = input.email.toLowerCase();
  if (await User.findOne({ where: { email }, transaction }))
    throw fieldError('email', 'This email is already used.', 409, 'CONFLICT');

  const employeeCode = input.employeeCode ?? (await nextEmployeeCode({ transaction }));
  if (await Employee.findOne({ where: { employeeCode }, transaction })) {
    throw fieldError('employeeCode', 'This employee code is already used.', 409, 'CONFLICT');
  }

  const created = await Employee.create(
    {
      employeeCode,
      firstName: input.firstName,
      lastName: input.lastName,
      displayName: input.displayName || `${input.firstName} ${input.lastName}`,
      phone: input.phone ?? null,
      jobTitle: input.jobTitle ?? null,
      hiredOn: input.hiredOn ?? null,
      status: 'ACTIVE',
      managerEmployeeId: managerId,
      dailyRequirementOverride: input.dailyRequirementOverride ?? 'INHERIT',
    },
    { transaction },
  );
  const createdUser = await User.create({ employeeId: created.id, email, status: 'INVITED' }, { transaction });
  await UserRole.create({ userId: createdUser.id, roleId: role.id }, { transaction });

  await audit(
    req,
    {
      action: 'EMPLOYEE_CREATED',
      resourceId: created.id,
      newValue: {
        employeeCode,
        email,
        role: roleCode,
        managerEmployeeId: managerId,
        dailyRequirementOverride: created.dailyRequirementOverride,
      },
    },
    transaction,
  );
  return { employee: created, user: createdUser };
}

// ---------- Updating ----------

const PROFILE_FIELDS = ['firstName', 'lastName', 'displayName', 'phone', 'jobTitle', 'hiredOn'];

/** Edits profile fields (EMP-003). Employee code and email are Admin-only (D-18). */
export async function updateEmployee(auth, id, input, req) {
  const { employee } = await loadVisibleEmployee(auth, id);

  if ((input.employeeCode !== undefined || input.email !== undefined) && !isAdmin(auth)) {
    throw new AppError(403, 'FORBIDDEN', 'Only an Admin can change the employee code or email.');
  }

  const changes = {};
  for (const field of PROFILE_FIELDS) {
    if (input[field] !== undefined && input[field] !== employee[field]) changes[field] = input[field];
  }
  if (input.employeeCode !== undefined && input.employeeCode !== employee.employeeCode) {
    changes.employeeCode = input.employeeCode;
  }
  const newEmail = input.email?.toLowerCase();
  const emailChanged = newEmail !== undefined && newEmail !== employee.user.email;
  if (emailChanged && employee.user.status !== 'INVITED') {
    throw fieldError('email', 'The email can only be changed before the account is activated.');
  }

  if (Object.keys(changes).length === 0 && !emailChanged) return buildDetail(employee);

  await sequelize.transaction(async (transaction) => {
    if (
      changes.employeeCode &&
      (await Employee.findOne({ where: { employeeCode: changes.employeeCode }, transaction }))
    ) {
      throw fieldError('employeeCode', 'This employee code is already used.', 409, 'CONFLICT');
    }
    if (emailChanged && (await User.findOne({ where: { email: newEmail }, transaction }))) {
      throw fieldError('email', 'This email is already used.', 409, 'CONFLICT');
    }

    const oldValue = Object.fromEntries(Object.keys(changes).map((field) => [field, employee[field]]));
    const newValue = { ...changes };
    await Employee.update(changes, { where: { id: employee.id }, transaction });

    if (emailChanged) {
      oldValue.email = employee.user.email;
      newValue.email = newEmail;
      await User.update({ email: newEmail }, { where: { id: employee.user.id }, transaction });
      // The old invitation went to the wrong address: cancel it. The Admin resends.
      await EmailVerificationToken.update(
        { usedAt: new Date() },
        { where: { userId: employee.user.id, usedAt: null }, transaction },
      );
    }
    await audit(req, { action: 'EMPLOYEE_UPDATED', resourceId: employee.id, oldValue, newValue }, transaction);
  });

  return buildDetail(await loadEmployee(employee.id));
}

/** Moves an employee to a new reporting manager, with loop protection (ACC-04, ACC-05). */
export async function changeManager(auth, id, managerId, req) {
  const { scope } = await loadVisibleEmployee(auth, id);

  if (!isAdmin(auth)) {
    if (Number(id) === Number(auth.employee.id)) {
      throw new AppError(403, 'FORBIDDEN', 'You cannot change your own manager.');
    }
    if (managerId == null) throw fieldError('managerEmployeeId', 'Choose a reporting manager.');
    if (!isInScope(scope, managerId)) throw fieldError('managerEmployeeId', 'Choose a manager from your team.');
  }

  await withHierarchyLock(async (transaction) => {
    const employee = await Employee.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
    const oldManagerId = employee.managerEmployeeId == null ? null : Number(employee.managerEmployeeId);
    if (oldManagerId === (managerId == null ? null : Number(managerId))) return;

    if (managerId != null) await assertValidManager(managerId, employee.id, { transaction });
    await employee.update({ managerEmployeeId: managerId }, { transaction });
    await audit(
      req,
      {
        action: 'MANAGER_CHANGED',
        resourceId: employee.id,
        oldValue: { managerEmployeeId: oldManagerId },
        newValue: { managerEmployeeId: managerId },
      },
      transaction,
    );
  });

  return buildDetail(await loadEmployee(id));
}

/**
 * Activates or deactivates an employee (EMP-003, AC-02, D-17).
 * Deactivating: their direct reports must be moved first (or in the same request),
 * the last Admin cannot be deactivated, and all their sessions and open links are cancelled.
 */
export async function changeStatus(auth, id, { status, moveReportsToEmployeeId, reason }, req) {
  await loadVisibleEmployee(auth, id);

  await withHierarchyLock(async (transaction) => {
    const employee = await loadEmployee(id, { transaction, lock: transaction.LOCK.UPDATE });
    if (employee.status === status) return;
    const context = { auth, req, transaction, reason: reason ?? null };
    if (status === 'INACTIVE') await deactivate(employee, moveReportsToEmployeeId, context);
    else await reactivate(employee, context);
  });

  return buildDetail(await loadEmployee(id));
}

async function deactivate(employee, moveReportsToEmployeeId, { auth, req, transaction, reason }) {
  const { user } = employee;
  if (Number(employee.id) === Number(auth.employee.id)) {
    throw new AppError(400, 'CANNOT_DEACTIVATE_SELF', 'You cannot deactivate your own account.');
  }
  const isLastAdmin =
    (await getRoleCode(employee.id, { transaction })) === 'ADMIN' && (await countUsableAdmins({ transaction })) <= 1;
  if (isLastAdmin) {
    throw new AppError(400, 'LAST_ADMIN', 'This is the last Admin. Give another person the Admin role first.');
  }

  const reportsMoved = await moveDirectReports(employee, moveReportsToEmployeeId, { req, transaction });

  await employee.update({ status: 'INACTIVE' }, { transaction });
  await User.update({ status: 'DISABLED' }, { where: { id: user.id }, transaction });
  const sessionsRevoked = await revokeAllSessions(user.id, 'DEACTIVATED', { transaction });
  // Open activation and reset links stop working too.
  const now = new Date();
  await EmailVerificationToken.update({ usedAt: now }, { where: { userId: user.id, usedAt: null }, transaction });
  await PasswordResetToken.update({ usedAt: now }, { where: { userId: user.id, usedAt: null }, transaction });

  await audit(
    req,
    {
      action: 'EMPLOYEE_DEACTIVATED',
      resourceId: employee.id,
      oldValue: { status: 'ACTIVE', accountStatus: user.status },
      newValue: { status: 'INACTIVE', accountStatus: 'DISABLED', sessionsRevoked, reportsMoved },
      reason,
    },
    transaction,
  );
}

/** Moves everyone who reports to `employee` to a new manager (D-17). Returns how many were moved. */
async function moveDirectReports(employee, newManagerId, { req, transaction }) {
  const reports = await findDirectReports(employee.id, { transaction });
  if (reports.length === 0) return 0;

  if (newManagerId == null) {
    const people = reports.length === 1 ? '1 person' : `${reports.length} people`;
    throw fieldError(
      'moveReportsToEmployeeId',
      `${employee.displayName} manages ${people}. Choose who they should report to.`,
    );
  }
  await assertValidManager(newManagerId, employee.id, { transaction, field: 'moveReportsToEmployeeId' });

  const reportIds = reports.map((report) => report.id);
  await Employee.update({ managerEmployeeId: newManagerId }, { where: { id: reportIds }, transaction });
  for (const reportId of reportIds) {
    // Sequential on purpose: all writes share this transaction's single connection.
    await audit(
      req,
      {
        action: 'MANAGER_CHANGED',
        resourceId: reportId,
        oldValue: { managerEmployeeId: Number(employee.id) },
        newValue: { managerEmployeeId: Number(newManagerId) },
        reason: `Previous manager ${employee.employeeCode} was deactivated`,
      },
      transaction,
    );
  }
  return reports.length;
}

async function reactivate(employee, { req, transaction, reason }) {
  const { user } = employee;
  // People who never set a password go back to "invited" and need a new invitation.
  const accountStatus = user.passwordHash ? 'ACTIVE' : 'INVITED';
  await employee.update({ status: 'ACTIVE' }, { transaction });
  await User.update({ status: accountStatus }, { where: { id: user.id }, transaction });
  await audit(
    req,
    {
      action: 'EMPLOYEE_REACTIVATED',
      resourceId: employee.id,
      oldValue: { status: 'INACTIVE', accountStatus: user.status },
      newValue: { status: 'ACTIVE', accountStatus },
      reason,
    },
    transaction,
  );
}

/** Sets INHERIT / REQUIRED / EXEMPT (DAY-002) and returns the effective result. */
export async function setReportsPolicy(auth, id, override, req) {
  const { employee } = await loadVisibleEmployee(auth, id);
  if (employee.dailyRequirementOverride !== override) {
    await sequelize.transaction(async (transaction) => {
      await Employee.update({ dailyRequirementOverride: override }, { where: { id: employee.id }, transaction });
      await audit(
        req,
        {
          action: 'REPORT_POLICY_CHANGED',
          resourceId: employee.id,
          oldValue: { dailyRequirementOverride: employee.dailyRequirementOverride },
          newValue: { dailyRequirementOverride: override },
        },
        transaction,
      );
    });
  }
  return effectiveRequirement(override, await getCompanyDailyReportingDefault());
}

/** Sends a fresh activation link; older links stop working. */
export async function resendInvitation(auth, id, req) {
  const { employee } = await loadVisibleEmployee(auth, id);
  if (employee.status !== 'ACTIVE' || employee.user.status !== 'INVITED') {
    throw new AppError(
      400,
      'NOT_INVITED',
      'Only active employees who have not activated their account can be re-invited.',
    );
  }

  const { token, expiresAt } = await sequelize.transaction(async (transaction) => {
    const invitation = await issueInvitationToken(employee.user.id, { transaction });
    await audit(req, { action: 'INVITATION_RESENT', resourceId: employee.id }, transaction);
    return invitation;
  });
  return sendInvitation({
    user: employee.user,
    employee,
    token,
    expiresAt,
    actorUserId: auth.user.id,
    requestId: req.id,
  });
}

/**
 * Stage 11B decision 2: the system deactivates someone on their relieving date. Same rules as a manual
 * deactivation (direct reports must be moved first, never the last Admin); the error is returned to the caller,
 * which reports it for HR instead of failing the whole run.
 */
export async function deactivateBySystem(employeeId, reason) {
  const req = { auth: { user: { id: null } }, id: null };
  return withHierarchyLock(async (transaction) => {
    const employee = await loadEmployee(employeeId, { transaction, lock: transaction.LOCK.UPDATE });
    if (!employee || employee.status === 'INACTIVE') return false;
    await deactivate(employee, null, { auth: { employee: { id: 0 } }, req, transaction, reason });
    return true;
  });
}
