import { Op } from 'sequelize';
import { sequelize, Employee, EmployeeEntityAssignment, LeavePolicy, LeaveType } from '../../database/models/index.js';
import { auditContext, recordAudit } from '../../services/audit.service.js';
import { AppError } from '../../utils/AppError.js';
import { requireEntityAccess } from '../hrms/hrms.service.js';

/** Leave types (row 109), entity policies (row 110) and employee overrides (rows 111, 112). */

const END = '9999-12-31';
const invalid = (field, message) =>
  new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', [{ field, message }]);

export const presentType = (t) => ({
  id: Number(t.id),
  entityId: Number(t.entityId),
  code: t.code,
  name: t.name,
  isPaid: t.isPaid,
  allowsHalfDay: t.allowsHalfDay,
  countsNonWorkingDays: t.countsNonWorkingDays,
  allowNegativeBalance: t.allowNegativeBalance,
  status: t.status,
});
const typeSnapshot = (t) => {
  const { id: _id, entityId: _e, ...rest } = presentType(t);
  return rest;
};

export async function listTypes(auth, { entityId, status }) {
  const entity = await requireEntityAccess(auth, entityId);
  const rows = await LeaveType.findAll({
    where: { entityId: entity.id, ...(status ? { status } : {}) },
    order: [['code', 'ASC']],
  });
  return rows.map(presentType);
}

/** A leave type the user may work with (its entity must be one of theirs). */
export async function findType(auth, id, { transaction, lock } = {}) {
  const type = await LeaveType.findByPk(id, { transaction, lock });
  if (!type) throw new AppError(404, 'NOT_FOUND', 'Leave type not found.');
  await requireEntityAccess(auth, type.entityId);
  return type;
}

async function ensureCodeFree(entityId, code, exceptId, transaction) {
  const taken = await LeaveType.findOne({
    where: { entityId, code, ...(exceptId ? { id: { [Op.ne]: exceptId } } : {}) },
    transaction,
  });
  if (taken) {
    throw new AppError(409, 'CONFLICT', 'Another leave type of this entity already uses this code.', [
      { field: 'code', message: 'Another leave type of this entity already uses this code.' },
    ]);
  }
}

export async function createType(auth, body, req) {
  const entity = await requireEntityAccess(auth, body.entityId);
  const created = await sequelize.transaction(async (transaction) => {
    await ensureCodeFree(entity.id, body.code, null, transaction);
    const row = await LeaveType.create({ ...body, entityId: entity.id, status: 'ACTIVE' }, { transaction });
    await recordAudit(
      {
        ...auditContext(req),
        action: 'LEAVE_TYPE_CREATED',
        resourceType: 'leave_type',
        resourceId: row.id,
        newValue: { entity: entity.code, ...typeSnapshot(row) },
      },
      transaction,
    );
    return row;
  });
  return presentType(created);
}

export async function updateType(auth, id, changes, req) {
  const updated = await sequelize.transaction(async (transaction) => {
    const row = await findType(auth, id, { transaction, lock: transaction.LOCK.UPDATE });
    if (changes.code && changes.code !== row.code)
      await ensureCodeFree(row.entityId, changes.code, row.id, transaction);
    const before = typeSnapshot(row);
    await row.update(changes, { transaction });
    await recordAudit(
      {
        ...auditContext(req),
        action: 'LEAVE_TYPE_UPDATED',
        resourceType: 'leave_type',
        resourceId: row.id,
        oldValue: before,
        newValue: typeSnapshot(row),
      },
      transaction,
    );
    return row;
  });
  return presentType(updated);
}

/* ---------------- Policies and employee overrides ---------------- */

const presentPolicy = (p) => ({
  id: Number(p.id),
  entityId: Number(p.entityId),
  leaveType: p.leaveType ? { id: Number(p.leaveType.id), code: p.leaveType.code, name: p.leaveType.name } : null,
  employee: p.employee
    ? { id: Number(p.employee.id), displayName: p.employee.displayName, employeeCode: p.employee.employeeCode }
    : null,
  entitlementDays: p.entitlementDays,
  accrualCycle: p.accrualCycle,
  maxBalance: p.maxBalance,
  carryForwardMax: p.carryForwardMax,
  isPaidOverride: p.isPaidOverride,
  minServiceDays: p.minServiceDays,
  effectiveFrom: p.effectiveFrom,
  effectiveTo: p.effectiveTo,
  status: p.status,
});
const policySnapshot = (p) => {
  const { id: _id, leaveType: _t, employee: _e, entityId: _n, ...rest } = presentPolicy(p);
  return { ...rest, leaveTypeId: Number(p.leaveTypeId), employeeId: p.employeeId ? Number(p.employeeId) : null };
};
const policyInclude = () => [
  { model: LeaveType, as: 'leaveType', attributes: ['id', 'code', 'name'] },
  { model: Employee, as: 'employee', attributes: ['id', 'displayName', 'employeeCode'] },
];

export async function listPolicies(auth, { entityId }) {
  const entity = await requireEntityAccess(auth, entityId);
  const rows = await LeavePolicy.findAll({
    where: { entityId: entity.id },
    include: policyInclude(),
    order: [
      ['leaveTypeId', 'ASC'],
      ['employeeId', 'ASC'],
      ['effectiveFrom', 'DESC'],
    ],
  });
  return rows.map(presentPolicy);
}

function checkPolicy(v) {
  if (v.effectiveTo && v.effectiveTo < v.effectiveFrom) {
    throw invalid('effectiveTo', 'The end date cannot be before the start date.');
  }
  if (v.isPaidOverride != null && !v.employeeId) {
    throw invalid('isPaidOverride', 'Paid / unpaid can only be overridden for one person; set it on the leave type.');
  }
}

/** One active policy per leave type and scope (everyone, or one person) on any date. */
async function ensureNoOverlap(v, exceptId, transaction) {
  if (v.status !== 'ACTIVE') return;
  const others = await LeavePolicy.findAll({
    where: {
      leaveTypeId: v.leaveTypeId,
      employeeId: v.employeeId ?? null,
      status: 'ACTIVE',
      ...(exceptId ? { id: { [Op.ne]: exceptId } } : {}),
    },
    transaction,
  });
  const clash = others.find(
    (o) => o.effectiveFrom <= (v.effectiveTo ?? END) && v.effectiveFrom <= (o.effectiveTo ?? END),
  );
  if (clash) {
    throw new AppError(
      409,
      'POLICY_OVERLAP',
      `Another policy for this leave type already applies from ${clash.effectiveFrom}${clash.effectiveTo ? ` to ${clash.effectiveTo}` : ''}. End it first.`,
      [{ field: 'effectiveFrom', message: 'Overlaps another active policy for the same people.' }],
    );
  }
}

export async function createPolicy(auth, body, req) {
  const type = await findType(auth, body.leaveTypeId);
  const values = { ...body, entityId: Number(type.entityId), status: 'ACTIVE' };
  checkPolicy(values);
  const id = await sequelize.transaction(async (transaction) => {
    if (values.employeeId) {
      const member = await EmployeeEntityAssignment.findOne({
        where: { entityId: type.entityId, employeeId: values.employeeId },
        transaction,
      });
      if (!member) throw invalid('employeeId', 'This person is not assigned to the entity.');
    }
    await ensureNoOverlap(values, null, transaction);
    const row = await LeavePolicy.create({ ...values, createdByUserId: auth.user.id }, { transaction });
    await recordAudit(
      {
        ...auditContext(req),
        action: 'LEAVE_POLICY_CREATED',
        resourceType: 'leave_policy',
        resourceId: row.id,
        newValue: { leaveType: type.code, ...policySnapshot(row) },
        reason: values.employeeId ? 'Employee override' : null,
      },
      transaction,
    );
    return row.id;
  });
  return presentPolicy(await LeavePolicy.findByPk(id, { include: policyInclude() }));
}

export async function updatePolicy(auth, id, changes, req) {
  await sequelize.transaction(async (transaction) => {
    const row = await LeavePolicy.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!row) throw new AppError(404, 'NOT_FOUND', 'Leave policy not found.');
    await requireEntityAccess(auth, row.entityId);
    const before = policySnapshot(row);
    const merged = { ...before, ...changes };
    checkPolicy(merged);
    await ensureNoOverlap(merged, row.id, transaction);
    await row.update(changes, { transaction });
    await recordAudit(
      {
        ...auditContext(req),
        action: 'LEAVE_POLICY_UPDATED',
        resourceType: 'leave_policy',
        resourceId: row.id,
        oldValue: before,
        newValue: policySnapshot(row),
      },
      transaction,
    );
  });
  return presentPolicy(await LeavePolicy.findByPk(id, { include: policyInclude() }));
}

/** The policy for a person, type and date: an override wins over the entity policy (row 111). */
export async function resolveLeavePolicy(leaveTypeId, employeeId, date, { transaction } = {}) {
  const covering = {
    status: 'ACTIVE',
    effectiveFrom: { [Op.lte]: date },
    [Op.or]: [{ effectiveTo: null }, { effectiveTo: { [Op.gte]: date } }],
  };
  return (
    (await LeavePolicy.findOne({
      where: { leaveTypeId, employeeId, ...covering },
      order: [['effectiveFrom', 'DESC']],
      transaction,
    })) ??
    (await LeavePolicy.findOne({
      where: { leaveTypeId, employeeId: null, ...covering },
      order: [['effectiveFrom', 'DESC']],
      transaction,
    }))
  );
}
