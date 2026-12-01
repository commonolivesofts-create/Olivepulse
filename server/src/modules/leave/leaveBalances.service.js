import { Op, UniqueConstraintError } from 'sequelize';
import {
  sequelize,
  Employee,
  EmployeeEntityAssignment,
  LeaveLedgerEntry,
  LeaveRequest,
  LeaveType,
  User,
} from '../../database/models/index.js';
import { auditContext, recordAudit } from '../../services/audit.service.js';
import { getEmployeeScope, isInScope } from '../../services/scope.service.js';
import { AppError } from '../../utils/AppError.js';
import { requireEntityAccess } from '../hrms/hrms.service.js';
import { entityEmployees } from '../hrms/schedule.service.js';
import { findType } from './leaveSetup.service.js';

/**
 * Leave balances from the ledger (rows 114–116, 120). A balance is the sum of a person's entries of one leave type
 * in one calendar year (decision 1): the year starts with OPENING / CARRY_FORWARD entries and every credit, use,
 * reversal and adjustment is its own entry. Nothing is overwritten; a correction is a new entry.
 */

const notFound = () => new AppError(404, 'NOT_FOUND', 'Employee not found.');
const round2 = (n) => Math.round(n * 100) / 100;
const yearRange = (year) => [`${year}-01-01`, `${year}-12-31`];

const BUCKET = {
  OPENING: 'opening',
  CARRY_FORWARD: 'carriedForward',
  ACCRUAL: 'accrued',
  ADJUSTMENT: 'adjusted',
  USE: 'used',
  REVERSAL: 'used',
  EXPIRY: 'expired',
};
export const emptyTotals = () => ({
  opening: 0,
  carriedForward: 0,
  accrued: 0,
  adjusted: 0,
  used: 0,
  expired: 0,
  balance: 0,
});

/** Own balances with view_own; others with view_team inside the data scope (out of scope = not found). */
async function requireVisible(auth, employeeId) {
  if (Number(employeeId) === Number(auth.employee.id)) {
    if (!auth.permissions.has('leave_balances.view_own')) {
      throw new AppError(403, 'FORBIDDEN', 'You do not have permission to do this.');
    }
    return;
  }
  const scope = await getEmployeeScope(auth);
  if (!auth.permissions.has('leave_balances.view_team') || !isInScope(scope, employeeId)) throw notFound();
}

/** Sums per employee and leave type for a year: { `${employeeId}|${typeId}`: totals }. */
export async function yearTotals(entityId, employeeIds, year, { transaction } = {}) {
  if (employeeIds.length === 0) return new Map();
  const rows = await LeaveLedgerEntry.findAll({
    attributes: ['employeeId', 'leaveTypeId', 'entryType', [sequelize.fn('SUM', sequelize.col('units')), 'total']],
    where: { entityId, employeeId: employeeIds, effectiveDate: { [Op.between]: yearRange(year) } },
    group: ['employeeId', 'leaveTypeId', 'entryType'],
    raw: true,
    transaction,
  });
  const totals = new Map();
  for (const r of rows) {
    const key = `${r.employeeId}|${r.leaveTypeId}`;
    const t = totals.get(key) ?? emptyTotals();
    const units = Number(r.total);
    t[BUCKET[r.entryType]] = round2(t[BUCKET[r.entryType]] + units);
    t.balance = round2(t.balance + units);
    totals.set(key, t);
  }
  return totals;
}

/** Days that pending requests reserve, per employee and leave type, for requests starting in the year. */
export async function pendingTotals(entityId, employeeIds, year, { transaction } = {}) {
  if (employeeIds.length === 0) return new Map();
  const rows = await LeaveRequest.findAll({
    attributes: ['employeeId', 'leaveTypeId', [sequelize.fn('SUM', sequelize.col('units')), 'total']],
    where: { entityId, employeeId: employeeIds, status: 'PENDING', fromDate: { [Op.between]: yearRange(year) } },
    group: ['employeeId', 'leaveTypeId'],
    raw: true,
    transaction,
  });
  return new Map(rows.map((r) => [`${r.employeeId}|${r.leaveTypeId}`, round2(Number(r.total))]));
}

/**
 * The plain view of a balance (enhancement stage 3): entitlement = opening + carried forward + credited + adjusted;
 * used = days taken; pending = days waiting for a decision; remaining = what can still be requested.
 */
export const summaryOf = (t, pending = 0) => ({
  entitlement: round2(t.opening + t.carriedForward + t.accrued + t.adjusted),
  usedDays: round2(-t.used),
  pending,
  remaining: round2(t.balance - pending),
});

/** One person's balances for every active leave type of the entity (row 134 "My balances"). */
export async function getBalances(auth, { entityId, employeeId, year }) {
  const entity = await requireEntityAccess(auth, entityId);
  const target = employeeId ?? Number(auth.employee.id);
  await requireVisible(auth, target);
  const employee = await Employee.findByPk(target, { attributes: ['id', 'displayName', 'employeeCode'] });
  if (!employee) throw notFound();
  const types = await LeaveType.findAll({ where: { entityId: entity.id }, order: [['code', 'ASC']] });
  const totals = await yearTotals(entity.id, [target], year);
  const pending = await pendingTotals(entity.id, [target], year);
  return {
    entity: { id: Number(entity.id), code: entity.code, name: entity.name },
    employee: { id: Number(employee.id), displayName: employee.displayName, employeeCode: employee.employeeCode },
    year,
    leaveYear: { from: `${year}-01-01`, to: `${year}-12-31` },
    types: types
      .map((t) => ({
        leaveType: { id: Number(t.id), code: t.code, name: t.name, isPaid: t.isPaid, status: t.status },
        ...(totals.get(`${target}|${t.id}`) ?? emptyTotals()),
        ...summaryOf(totals.get(`${target}|${t.id}`) ?? emptyTotals(), pending.get(`${target}|${t.id}`) ?? 0),
      }))
      // An inactive type is only listed while it still has entries this year.
      .filter((row) => row.leaveType.status === 'ACTIVE' || row.opening || row.balance || row.used || row.pending),
  };
}

/** Everyone in scope × every active leave type: the balance grid (row 121). */
export async function getTeamBalances(auth, { entityId, year }) {
  const entity = await requireEntityAccess(auth, entityId);
  const [from, to] = yearRange(year);
  const people = await entityEmployees(auth, entity, from, to);
  const types = await LeaveType.findAll({ where: { entityId: entity.id, status: 'ACTIVE' }, order: [['code', 'ASC']] });
  const totals = await yearTotals(
    entity.id,
    people.map((p) => Number(p.employee.id)),
    year,
  );
  return {
    entity: { id: Number(entity.id), code: entity.code, name: entity.name },
    year,
    types: types.map((t) => ({ id: Number(t.id), code: t.code, name: t.name })),
    rows: people.map(({ employee }) => ({
      employee: { id: Number(employee.id), displayName: employee.displayName, employeeCode: employee.employeeCode },
      balances: Object.fromEntries(
        types.map((t) => [t.id, (totals.get(`${employee.id}|${t.id}`) ?? emptyTotals()).balance]),
      ),
    })),
  };
}

/** The entries behind one balance, newest first (row 116). */
export async function getLedger(auth, { entityId, employeeId, leaveTypeId, year }) {
  const entity = await requireEntityAccess(auth, entityId);
  await requireVisible(auth, employeeId);
  const rows = await LeaveLedgerEntry.findAll({
    where: {
      entityId: entity.id,
      employeeId,
      leaveTypeId,
      effectiveDate: { [Op.between]: yearRange(year) },
    },
    include: [
      {
        model: User,
        as: 'createdBy',
        attributes: ['id'],
        include: [{ model: Employee, as: 'employee', attributes: ['displayName'] }],
      },
    ],
    order: [
      ['effectiveDate', 'DESC'],
      ['id', 'DESC'],
    ],
  });
  return rows.map((e) => ({
    id: Number(e.id),
    entryType: e.entryType,
    units: e.units,
    effectiveDate: e.effectiveDate,
    periodKey: e.periodKey,
    leaveRequestId: e.leaveRequestId ? Number(e.leaveRequestId) : null,
    reason: e.reason,
    createdBy: e.createdBy?.employee?.displayName ?? null,
    createdAt: e.createdAt,
  }));
}

/** Checks the person may be changed by this user and belongs to the entity during the year. */
async function requireTarget(auth, entity, employeeId, year, transaction) {
  const scope = await getEmployeeScope(auth);
  if (!isInScope(scope, employeeId)) throw notFound();
  const [from, to] = yearRange(year);
  const member = await EmployeeEntityAssignment.findOne({
    where: {
      entityId: entity.id,
      employeeId,
      effectiveFrom: { [Op.lte]: to },
      [Op.or]: [{ effectiveTo: null }, { effectiveTo: { [Op.gte]: from } }],
    },
    transaction,
  });
  if (!member) throw new AppError(409, 'NOT_IN_ENTITY', `The employee is not assigned to ${entity.code} in ${year}.`);
  // Serialises balance changes of this person (no two adjustments racing past the negative check).
  await Employee.findByPk(employeeId, { transaction, lock: transaction.LOCK.UPDATE });
}

/**
 * Opening balance of a year (row 114 / legacy carry-in): once per person, type and year. To change it later, use an
 * adjustment, so the history stays complete.
 */
export async function setOpening(auth, { leaveTypeId, employeeId, year, units, reason }, req) {
  const type = await findType(auth, leaveTypeId);
  const entity = await requireEntityAccess(auth, type.entityId);
  try {
    await sequelize.transaction(async (transaction) => {
      await requireTarget(auth, entity, employeeId, year, transaction);
      await LeaveLedgerEntry.create(
        {
          employeeId,
          entityId: entity.id,
          leaveTypeId: type.id,
          entryType: 'OPENING',
          units,
          effectiveDate: `${year}-01-01`,
          periodKey: String(year),
          reason,
          createdByUserId: auth.user.id,
        },
        { transaction },
      );
      await recordAudit(
        {
          ...auditContext(req),
          action: 'LEAVE_OPENING_SET',
          resourceType: 'employee',
          resourceId: employeeId,
          newValue: { leaveType: type.code, year, units },
          reason,
        },
        transaction,
      );
    });
  } catch (error) {
    if (error instanceof UniqueConstraintError) {
      throw new AppError(
        409,
        'OPENING_EXISTS',
        `There is already an opening balance for ${year}. Use an adjustment to change it.`,
      );
    }
    throw error;
  }
  return getBalances(auth, { entityId: entity.id, employeeId, year });
}

/**
 * Manual credit (+) or debit (−) with a reason (row 120). The balance of that year may not fall below zero unless the
 * leave type allows a negative balance.
 */
export async function adjust(auth, { leaveTypeId, employeeId, date, units, reason }, req) {
  const type = await findType(auth, leaveTypeId);
  const entity = await requireEntityAccess(auth, type.entityId);
  const year = Number(date.slice(0, 4));
  await sequelize.transaction(async (transaction) => {
    await requireTarget(auth, entity, employeeId, year, transaction);
    const current = (await yearTotals(entity.id, [employeeId], year, { transaction })).get(`${employeeId}|${type.id}`);
    const after = round2((current?.balance ?? 0) + units);
    if (after < 0 && !type.allowNegativeBalance) {
      throw new AppError(
        409,
        'NEGATIVE_BALANCE',
        `This would leave ${after} days. ${type.name} does not allow a negative balance.`,
        [{ field: 'units', message: `At most ${current?.balance ?? 0} can be taken off.` }],
      );
    }
    await LeaveLedgerEntry.create(
      {
        employeeId,
        entityId: entity.id,
        leaveTypeId: type.id,
        entryType: 'ADJUSTMENT',
        units,
        effectiveDate: date,
        reason,
        createdByUserId: auth.user.id,
      },
      { transaction },
    );
    await recordAudit(
      {
        ...auditContext(req),
        action: 'LEAVE_BALANCE_ADJUSTED',
        resourceType: 'employee',
        resourceId: employeeId,
        oldValue: { leaveType: type.code, year, balance: current?.balance ?? 0 },
        newValue: { leaveType: type.code, year, balance: after, units },
        reason,
      },
      transaction,
    );
  });
  return getBalances(auth, { entityId: entity.id, employeeId, year });
}
