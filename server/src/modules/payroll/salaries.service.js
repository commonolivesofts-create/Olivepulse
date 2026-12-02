import { Op } from 'sequelize';
import {
  sequelize,
  Employee,
  EmployeeEntityAssignment,
  EmployeePayrollProfile,
  EmployeeSalaryAssignment,
  SalaryHold,
  SalaryStructure,
  User,
} from '../../database/models/index.js';
import { auditContext, recordAudit } from '../../services/audit.service.js';
import { getEmployeeScope, isInScope } from '../../services/scope.service.js';
import { canEncryptPayroll, encryptPayrollSecret } from '../../services/secretBox.js';
import { AppError } from '../../utils/AppError.js';
import { addDays, localDate } from '../../utils/workTime.js';
import { requireEntityAccess } from '../hrms/hrms.service.js';
import { breakdown, findStructure } from './payrollSetup.service.js';

/**
 * Employee salaries (row 142), revisions and holds (row 143) and payroll profiles. Salaries are confidential: only
 * people with `salaries.view` see them, only for employees in their data scope; outside it the answer is 404.
 */

const END = '9999-12-31';
const invalid = (field, message) =>
  new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', [{ field, message }]);
const notFound = () => new AppError(404, 'NOT_FOUND', 'Employee not found.');
const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

export async function requireEmployee(auth, entityId, employeeId, transaction) {
  const entity = await requireEntityAccess(auth, entityId);
  const scope = await getEmployeeScope(auth);
  if (!isInScope(scope, employeeId)) throw notFound();
  const member = await EmployeeEntityAssignment.findOne({ where: { entityId: entity.id, employeeId }, transaction });
  const employee = member ? await Employee.findByPk(employeeId, { transaction }) : null;
  if (!employee) throw notFound();
  return { entity, employee };
}

const person = (e) => (e ? { id: Number(e.id), displayName: e.displayName, employeeCode: e.employeeCode } : null);

/* ---------------- Overview ---------------- */

/** Everyone assigned to the entity (in scope) with their current salary, pending changes, hold and profile state. */
export async function listSalaries(auth, { entityId, date: day }) {
  const entity = await requireEntityAccess(auth, entityId);
  const date = day ?? localDate(new Date(), entity.timezone);
  const scope = await getEmployeeScope(auth);
  const members = await EmployeeEntityAssignment.findAll({
    where: { entityId: entity.id, ...(scope.all ? {} : { employeeId: scope.employeeIds }) },
    // Inactive people are not listed (2026-12-02: they appear only in the Employees module).
    include: [
      {
        model: Employee,
        as: 'employee',
        attributes: ['id', 'displayName', 'employeeCode', 'status'],
        where: { status: 'ACTIVE' },
      },
    ],
  });
  const ids = [...new Set(members.map((m) => Number(m.employeeId)))];
  const [assignments, holds, profiles] = await Promise.all([
    EmployeeSalaryAssignment.findAll({
      where: { entityId: entity.id, employeeId: ids, status: ['APPROVED', 'PENDING'] },
      include: [{ model: SalaryStructure, as: 'structure', attributes: ['id', 'code', 'name'] }],
    }),
    SalaryHold.findAll({ where: { entityId: entity.id, employeeId: ids, releasedAt: null } }),
    EmployeePayrollProfile.findAll({ where: { employeeId: ids } }),
  ]);
  const seen = new Set();
  const rows = [];
  for (const m of members) {
    const empId = Number(m.employeeId);
    if (seen.has(empId) || !m.employee) continue;
    seen.add(empId);
    const own = assignments.filter((a) => Number(a.employeeId) === empId);
    const current = own.find(
      (a) => a.status === 'APPROVED' && a.effectiveFrom <= date && date <= (a.effectiveTo ?? END),
    );
    const upcoming = own.find((a) => a.status === 'APPROVED' && a.effectiveFrom > date);
    const profile = profiles.find((p) => Number(p.employeeId) === empId);
    rows.push({
      employee: { ...person(m.employee), status: m.employee.status },
      current: current
        ? {
            id: Number(current.id),
            baseAmount: current.baseAmount,
            effectiveFrom: current.effectiveFrom,
            structure: { id: Number(current.structure.id), code: current.structure.code, name: current.structure.name },
          }
        : null,
      upcoming: upcoming ? { baseAmount: upcoming.baseAmount, effectiveFrom: upcoming.effectiveFrom } : null,
      pendingCount: own.filter((a) => a.status === 'PENDING').length,
      onHold: holds.some((h) => Number(h.employeeId) === empId),
      profileComplete: Boolean(profile?.pan && profile?.bankAccountEnc && profile?.ifsc),
    });
  }
  return rows.sort((a, b) => a.employee.displayName.localeCompare(b.employee.displayName));
}

/* ---------------- One employee ---------------- */

const presentAssignment = (a, previous) => ({
  id: Number(a.id),
  structure: a.structure ? { id: Number(a.structure.id), code: a.structure.code, name: a.structure.name } : null,
  baseAmount: a.baseAmount,
  previousAmount: previous?.baseAmount ?? null,
  changePercent: previous?.baseAmount
    ? round2(((a.baseAmount - previous.baseAmount) / previous.baseAmount) * 100)
    : null,
  effectiveFrom: a.effectiveFrom,
  effectiveTo: a.effectiveTo,
  changeType: a.changeType,
  reason: a.reason,
  status: a.status,
  createdBy: a.createdBy?.employee ? person(a.createdBy.employee) : null,
  approvedBy: a.approvedBy?.employee ? person(a.approvedBy.employee) : null,
  approvedAt: a.approvedAt,
  createdAt: a.createdAt,
});

const userWithName = (as) => ({
  model: User,
  as,
  attributes: ['id'],
  include: [{ model: Employee, as: 'employee', attributes: ['id', 'displayName', 'employeeCode'] }],
});

export const presentProfile = (p) => ({
  pan: p?.pan ?? null,
  uan: p?.uan ?? null,
  esicNo: p?.esicNo ?? null,
  pfApplicable: p?.pfApplicable ?? false,
  esicApplicable: p?.esicApplicable ?? false,
  ptApplicable: p?.ptApplicable ?? false,
  bankName: p?.bankName ?? null,
  // The full account number is never sent back; only its last 4 digits.
  bankAccountHint: p?.bankAccountHint ?? null,
  hasBankAccount: Boolean(p?.bankAccountEnc),
  ifsc: p?.ifsc ?? null,
  accountHolder: p?.accountHolder ?? null,
  updatedAt: p?.updatedAt ?? null,
});

export async function getEmployeeSalary(auth, { entityId, employeeId, date: day }) {
  const { entity, employee } = await requireEmployee(auth, entityId, employeeId);
  const date = day ?? localDate(new Date(), entity.timezone);
  const rows = await EmployeeSalaryAssignment.findAll({
    where: { entityId: entity.id, employeeId },
    include: [
      { model: SalaryStructure, as: 'structure', attributes: ['id', 'code', 'name'] },
      userWithName('createdBy'),
      userWithName('approvedBy'),
    ],
    order: [
      ['effectiveFrom', 'ASC'],
      ['id', 'ASC'],
    ],
  });
  let previousApproved = null;
  const history = rows.map((a) => {
    const item = presentAssignment(a, a.status === 'REJECTED' ? null : previousApproved);
    if (a.status === 'APPROVED') previousApproved = a;
    return item;
  });
  const current = rows.find(
    (a) => a.status === 'APPROVED' && a.effectiveFrom <= date && date <= (a.effectiveTo ?? END),
  );
  let currentBreakdown = null;
  if (current) {
    const structure = await findStructure(auth, current.structureId);
    currentBreakdown = { assignmentId: Number(current.id), ...breakdown(structure, current.baseAmount) };
  }
  const [holds, profile] = await Promise.all([
    SalaryHold.findAll({ where: { entityId: entity.id, employeeId }, order: [['createdAt', 'DESC']] }),
    EmployeePayrollProfile.findByPk(employeeId),
  ]);
  return {
    entity: { id: Number(entity.id), code: entity.code, name: entity.name },
    employee: person(employee),
    history: history.reverse(),
    current: currentBreakdown,
    holds: holds.map((h) => ({
      id: Number(h.id),
      fromMonth: h.fromMonth,
      reason: h.reason,
      createdAt: h.createdAt,
      releasedAt: h.releasedAt,
      releaseReason: h.releaseReason,
    })),
    profile: presentProfile(profile),
    canEncryptBankAccount: canEncryptPayroll(),
  };
}

/* ---------------- Proposing and approving salaries ---------------- */

async function latestApproved(entityId, employeeId, transaction) {
  return EmployeeSalaryAssignment.findOne({
    where: { entityId, employeeId, status: 'APPROVED' },
    order: [['effectiveFrom', 'DESC']],
    transaction,
  });
}

function checkChange(body, latest) {
  if (!latest && body.changeType !== 'INITIAL') {
    throw invalid('changeType', 'This person has no approved salary yet: use "Initial salary".');
  }
  if (latest && body.changeType === 'INITIAL') {
    throw invalid('changeType', 'This person already has a salary: choose the kind of revision.');
  }
  if (latest && body.effectiveFrom <= latest.effectiveFrom) {
    throw invalid(
      'effectiveFrom',
      `A revision must start after the current salary started (${latest.effectiveFrom}); approved history is never rewritten.`,
    );
  }
  if (latest && body.changeType === 'INCREASE' && body.baseAmount <= latest.baseAmount) {
    throw invalid('baseAmount', 'An increase must be more than the current salary.');
  }
  if (latest && body.changeType === 'DECREASE' && body.baseAmount >= latest.baseAmount) {
    throw invalid('baseAmount', 'A decrease must be less than the current salary.');
  }
}

export async function proposeSalary(auth, body, req) {
  const id = await sequelize.transaction(async (transaction) => {
    const { entity, employee } = await requireEmployee(auth, body.entityId, body.employeeId, transaction);
    const structure = await findStructure(auth, body.structureId, { transaction });
    if (Number(structure.entityId) !== Number(entity.id)) {
      throw invalid('structureId', 'Choose a salary structure of this entity.');
    }
    if (structure.status !== 'ACTIVE') throw invalid('structureId', 'This salary structure is inactive.');
    if (body.effectiveFrom < structure.effectiveFrom || body.effectiveFrom > (structure.effectiveTo ?? END)) {
      throw invalid('effectiveFrom', 'The salary structure does not apply on this date.');
    }
    breakdown(structure, body.baseAmount); // refuses a structure that cannot be calculated for this amount
    // Lock the person's salary rows so two proposals cannot pass the checks at the same time.
    await EmployeeSalaryAssignment.findAll({
      where: { entityId: entity.id, employeeId: employee.id },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    const pending = await EmployeeSalaryAssignment.findOne({
      where: { entityId: entity.id, employeeId: employee.id, status: 'PENDING' },
      transaction,
    });
    if (pending) {
      throw new AppError(409, 'PENDING_EXISTS', 'A salary change for this person is already waiting for approval.');
    }
    checkChange(body, await latestApproved(entity.id, employee.id, transaction));
    const row = await EmployeeSalaryAssignment.create(
      {
        employeeId: employee.id,
        entityId: entity.id,
        structureId: structure.id,
        baseAmount: body.baseAmount,
        effectiveFrom: body.effectiveFrom,
        changeType: body.changeType,
        reason: body.reason,
        status: 'PENDING',
        createdByUserId: auth.user.id,
      },
      { transaction },
    );
    await recordAudit(
      {
        ...auditContext(req),
        action: 'SALARY_PROPOSED',
        resourceType: 'salary_assignment',
        resourceId: row.id,
        // Amounts are confidential; the audit keeps the facts without them (who, whom, when, which structure).
        newValue: {
          employee: employee.employeeCode,
          entity: entity.code,
          structure: structure.code,
          effectiveFrom: body.effectiveFrom,
          changeType: body.changeType,
        },
        reason: body.reason,
      },
      transaction,
    );
    return row.id;
  });
  return { id: Number(id), status: 'PENDING' };
}

export async function decideSalary(auth, id, { decision, remark }, req) {
  return sequelize.transaction(async (transaction) => {
    const row = await EmployeeSalaryAssignment.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!row) throw new AppError(404, 'NOT_FOUND', 'Salary change not found.');
    const { entity, employee } = await requireEmployee(auth, row.entityId, row.employeeId, transaction);
    if (row.status !== 'PENDING') throw new AppError(409, 'WRONG_STATE', 'This salary change is already decided.');
    if (Number(employee.id) === Number(auth.employee.id)) {
      throw new AppError(403, 'SELF_APPROVAL', 'You cannot approve or reject a change to your own salary.');
    }
    if (decision === 'APPROVE') {
      const latest = await latestApproved(entity.id, employee.id, transaction);
      checkChange(row, latest);
      if (latest && (latest.effectiveTo ?? END) >= row.effectiveFrom) {
        await latest.update({ effectiveTo: addDays(row.effectiveFrom, -1) }, { transaction });
      }
      await row.update({ status: 'APPROVED', approvedByUserId: auth.user.id, approvedAt: new Date() }, { transaction });
    } else {
      await row.update({ status: 'REJECTED', approvedByUserId: auth.user.id, approvedAt: new Date() }, { transaction });
    }
    await recordAudit(
      {
        ...auditContext(req),
        action: decision === 'APPROVE' ? 'SALARY_APPROVED' : 'SALARY_REJECTED',
        resourceType: 'salary_assignment',
        resourceId: row.id,
        newValue: { employee: employee.employeeCode, entity: entity.code, effectiveFrom: row.effectiveFrom },
        reason: remark ?? null,
      },
      transaction,
    );
    return { id: Number(row.id), status: row.status };
  });
}

/** Salary changes waiting for approval in an entity (people in scope). */
export async function listPending(auth, { entityId }) {
  const entity = await requireEntityAccess(auth, entityId);
  const scope = await getEmployeeScope(auth);
  const rows = await EmployeeSalaryAssignment.findAll({
    where: {
      entityId: entity.id,
      status: 'PENDING',
      ...(scope.all ? {} : { employeeId: { [Op.in]: scope.employeeIds } }),
    },
    include: [
      // Inactive people are not listed (2026-12-02).
      {
        model: Employee,
        as: 'employee',
        attributes: ['id', 'displayName', 'employeeCode'],
        where: { status: 'ACTIVE' },
      },
      { model: SalaryStructure, as: 'structure', attributes: ['id', 'code', 'name'] },
      userWithName('createdBy'),
    ],
    order: [['createdAt', 'ASC']],
  });
  const result = [];
  for (const row of rows) {
    const latest = await latestApproved(entity.id, row.employeeId);
    result.push({
      ...presentAssignment(row, latest),
      employee: person(row.employee),
      isSelf: Number(row.employeeId) === Number(auth.employee.id),
    });
  }
  return result;
}

/* ---------------- Holds ---------------- */

export async function holdSalary(auth, { entityId, employeeId, fromMonth, reason }, req) {
  return sequelize.transaction(async (transaction) => {
    const { entity, employee } = await requireEmployee(auth, entityId, employeeId, transaction);
    const active = await SalaryHold.findOne({
      where: { entityId: entity.id, employeeId: employee.id, releasedAt: null },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (active) throw new AppError(409, 'ALREADY_ON_HOLD', 'This salary is already on hold.');
    const hold = await SalaryHold.create(
      { entityId: entity.id, employeeId: employee.id, fromMonth, reason, createdByUserId: auth.user.id },
      { transaction },
    );
    await recordAudit(
      {
        ...auditContext(req),
        action: 'SALARY_HELD',
        resourceType: 'salary_hold',
        resourceId: hold.id,
        newValue: { employee: employee.employeeCode, entity: entity.code, fromMonth },
        reason,
      },
      transaction,
    );
    return { id: Number(hold.id), fromMonth };
  });
}

export async function releaseHold(auth, holdId, { reason }, req) {
  return sequelize.transaction(async (transaction) => {
    const hold = await SalaryHold.findByPk(holdId, { transaction, lock: transaction.LOCK.UPDATE });
    if (!hold) throw new AppError(404, 'NOT_FOUND', 'Hold not found.');
    const { entity, employee } = await requireEmployee(auth, hold.entityId, hold.employeeId, transaction);
    if (hold.releasedAt) throw new AppError(409, 'WRONG_STATE', 'This hold is already released.');
    await hold.update(
      { releasedAt: new Date(), releasedByUserId: auth.user.id, releaseReason: reason },
      { transaction },
    );
    await recordAudit(
      {
        ...auditContext(req),
        action: 'SALARY_RELEASED',
        resourceType: 'salary_hold',
        resourceId: hold.id,
        newValue: { employee: employee.employeeCode, entity: entity.code, fromMonth: hold.fromMonth },
        reason,
      },
      transaction,
    );
    return { id: Number(hold.id), releasedAt: hold.releasedAt };
  });
}

/* ---------------- Payroll profile ---------------- */

export async function saveProfile(auth, { entityId, employeeId, bankAccount, ...fields }, req) {
  return sequelize.transaction(async (transaction) => {
    const { employee } = await requireEmployee(auth, entityId, employeeId, transaction);
    const existing = await EmployeePayrollProfile.findByPk(employee.id, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    const before = presentProfile(existing);
    const values = { ...fields, updatedByUserId: auth.user.id };
    if (bankAccount === null) {
      Object.assign(values, { bankAccountEnc: null, bankAccountHint: null });
    } else if (bankAccount !== undefined) {
      Object.assign(values, {
        bankAccountEnc: encryptPayrollSecret(bankAccount),
        bankAccountHint: bankAccount.slice(-4),
      });
    }
    const profile = existing
      ? await existing.update(values, { transaction })
      : await EmployeePayrollProfile.create({ employeeId: employee.id, ...values }, { transaction });
    const after = presentProfile(profile);
    await recordAudit(
      {
        ...auditContext(req),
        action: 'PAYROLL_PROFILE_UPDATED',
        resourceType: 'payroll_profile',
        resourceId: employee.id,
        // Only the last 4 digits of the account number ever reach the audit log.
        oldValue: before,
        newValue: after,
      },
      transaction,
    );
    return after;
  });
}
