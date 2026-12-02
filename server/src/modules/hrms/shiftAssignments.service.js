import { Op } from 'sequelize';
import {
  sequelize,
  Employee,
  EmployeeEntityAssignment,
  EmployeeShiftAssignment,
  Shift,
} from '../../database/models/index.js';
import { auditContext, recordAudit } from '../../services/audit.service.js';
import { getEmployeeScope, isInScope } from '../../services/scope.service.js';
import { AppError } from '../../utils/AppError.js';
import { addDays, localDate } from '../../utils/workTime.js';
import { requireEntityAccess } from './hrms.service.js';

/**
 * Shift assignments (spreadsheet rows 41–43): dated REGULAR assignments and TEMPORARY overrides that win over them.
 * No overlap within one type; a new REGULAR assignment closes the open-ended one before it, so history is kept.
 */

const END = '9999-12-31';
const overlaps = (a, from, to) => a.effectiveFrom <= (to ?? END) && from <= (a.effectiveTo ?? END);

const present = (row) => ({
  id: Number(row.id),
  employee: row.employee
    ? { id: Number(row.employee.id), displayName: row.employee.displayName, employeeCode: row.employee.employeeCode }
    : { id: Number(row.employeeId) },
  shift: row.shift ? { id: Number(row.shift.id), code: row.shift.code, name: row.shift.name } : null,
  assignmentType: row.assignmentType,
  effectiveFrom: row.effectiveFrom,
  effectiveTo: row.effectiveTo,
  reason: row.reason,
  cancelled: row.endedAt !== null,
});

// A function, not a shared constant: Sequelize writes into include definitions.
const include = () => [
  { model: Employee, as: 'employee', attributes: ['id', 'displayName', 'employeeCode'] },
  { model: Shift, as: 'shift', attributes: ['id', 'code', 'name'] },
];

export async function listAssignments(auth, { entityId, employeeId, current }) {
  const entity = await requireEntityAccess(auth, entityId);
  const scope = await getEmployeeScope(auth);
  // Inactive people's assignments are not listed (2026-12-02: they appear only in the Employees module).
  const where = { entityId: entity.id, endedAt: null, '$employee.status$': 'ACTIVE' };
  if (employeeId) where.employeeId = employeeId;
  else if (!scope.all) where.employeeId = scope.employeeIds;
  if (employeeId && !isInScope(scope, employeeId)) throw new AppError(404, 'NOT_FOUND', 'Employee not found.');
  if (current) {
    const today = localDate(new Date(), entity.timezone);
    where[Op.or] = [{ effectiveTo: null }, { effectiveTo: { [Op.gte]: today } }];
  }
  const rows = await EmployeeShiftAssignment.findAll({
    where,
    include: include(),
    order: [
      ['effectiveFrom', 'DESC'],
      ['id', 'DESC'],
    ],
    limit: 500,
  });
  return rows.map(present);
}

/**
 * Works out what assigning would do for one employee, without saving: the conflict (if any) and the open-ended
 * REGULAR assignment it would close. Used by both the single save and the bulk preview.
 */
async function plan(auth, entity, shift, employeeId, input, transaction) {
  const { assignmentType, effectiveFrom, effectiveTo } = input;
  const scope = await getEmployeeScope(auth);
  const employee = await Employee.findByPk(employeeId, {
    attributes: ['id', 'displayName', 'employeeCode', 'status'],
    transaction,
    lock: transaction ? transaction.LOCK.UPDATE : undefined,
  });
  if (!employee || !isInScope(scope, employeeId)) return { employee, problem: 'Employee not found.' };
  if (employee.status !== 'ACTIVE') return { employee, problem: 'The employee is inactive.' };

  // The whole period must be inside one assignment of the employee to this entity.
  const memberships = await EmployeeEntityAssignment.findAll({
    where: { employeeId, entityId: entity.id },
    transaction,
  });
  const inside = memberships.some(
    (m) =>
      m.effectiveFrom <= effectiveFrom &&
      (m.effectiveTo === null || (effectiveTo !== null && m.effectiveTo >= effectiveTo)),
  );
  if (!inside) return { employee, problem: `Not assigned to ${entity.code} for the whole period.` };

  const existing = await EmployeeShiftAssignment.findAll({
    where: { employeeId, entityId: entity.id, assignmentType, endedAt: null },
    include: include(),
    transaction,
  });
  let close = null;
  const clashing = existing.filter((a) => overlaps(a, effectiveFrom, effectiveTo));
  for (const a of clashing) {
    // An open-ended REGULAR assignment that started earlier is ended the day before the new one.
    if (assignmentType === 'REGULAR' && a.effectiveTo === null && a.effectiveFrom < effectiveFrom && !close) close = a;
    else {
      return {
        employee,
        problem: `Overlaps the ${assignmentType.toLowerCase()} assignment ${a.shift.code} from ${a.effectiveFrom}${a.effectiveTo ? ` to ${a.effectiveTo}` : ''}.`,
      };
    }
  }
  return { employee, problem: null, close };
}

async function apply(auth, entity, shift, planned, input, req, transaction) {
  if (planned.close) {
    const newEnd = addDays(input.effectiveFrom, -1);
    await planned.close.update({ effectiveTo: newEnd }, { transaction });
    await recordAudit(
      {
        ...auditContext(req),
        action: 'SHIFT_ASSIGNMENT_ENDED',
        resourceType: 'employee',
        resourceId: planned.employee.id,
        oldValue: { assignmentId: Number(planned.close.id), effectiveTo: null },
        newValue: { assignmentId: Number(planned.close.id), effectiveTo: newEnd },
        reason: 'Replaced by a new regular shift',
      },
      transaction,
    );
  }
  const created = await EmployeeShiftAssignment.create(
    {
      employeeId: planned.employee.id,
      entityId: entity.id,
      shiftId: shift.id,
      assignmentType: input.assignmentType,
      effectiveFrom: input.effectiveFrom,
      effectiveTo: input.effectiveTo,
      reason: input.reason ?? null,
      createdByUserId: auth.user.id,
    },
    { transaction },
  );
  await recordAudit(
    {
      ...auditContext(req),
      action: 'SHIFT_ASSIGNED',
      resourceType: 'employee',
      resourceId: planned.employee.id,
      newValue: {
        assignmentId: Number(created.id),
        shift: shift.code,
        type: input.assignmentType,
        effectiveFrom: input.effectiveFrom,
        effectiveTo: input.effectiveTo,
      },
      reason: input.reason ?? null,
    },
    transaction,
  );
  return created;
}

async function loadShift(entity, shiftId) {
  const shift = await Shift.findByPk(shiftId);
  if (!shift || Number(shift.entityId) !== Number(entity.id)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', [
      { field: 'shiftId', message: 'Choose a shift of this entity.' },
    ]);
  }
  if (shift.status !== 'ACTIVE') {
    throw new AppError(409, 'SHIFT_INACTIVE', 'This shift is inactive.', [
      { field: 'shiftId', message: 'Choose an active shift.' },
    ]);
  }
  return shift;
}

function checkInput(input) {
  if (input.effectiveTo && input.effectiveTo < input.effectiveFrom) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', [
      { field: 'effectiveTo', message: 'The end date cannot be before the start date.' },
    ]);
  }
  if (input.assignmentType === 'TEMPORARY' && (!input.effectiveTo || !input.reason)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', [
      !input.effectiveTo
        ? { field: 'effectiveTo', message: 'A temporary shift needs an end date.' }
        : { field: 'reason', message: 'Give the reason for the temporary shift.' },
    ]);
  }
}

export async function assignShift(auth, input, req) {
  checkInput(input);
  const entity = await requireEntityAccess(auth, input.entityId);
  const shift = await loadShift(entity, input.shiftId);
  const id = await sequelize.transaction(async (transaction) => {
    const planned = await plan(auth, entity, shift, input.employeeId, input, transaction);
    if (planned.problem) {
      const notFound = planned.problem === 'Employee not found.';
      throw new AppError(notFound ? 404 : 409, notFound ? 'NOT_FOUND' : 'ASSIGNMENT_CONFLICT', planned.problem);
    }
    return (await apply(auth, entity, shift, planned, input, req, transaction)).id;
  });
  return present(await EmployeeShiftAssignment.findByPk(id, { include: include() }));
}

/**
 * Bulk assignment (row 42): every employee is checked on its own; with `preview` nothing is saved. When saving, each
 * employee is saved in its own transaction, so one conflict never undoes the others (partial failures reported).
 */
export async function bulkAssign(auth, input, req) {
  checkInput(input);
  const entity = await requireEntityAccess(auth, input.entityId);
  const shift = await loadShift(entity, input.shiftId);
  const results = [];
  for (const employeeId of [...new Set(input.employeeIds)]) {
    let result;
    if (input.preview) {
      const planned = await plan(auth, entity, shift, employeeId, input, null);
      result = planned.problem
        ? { employeeId, status: 'CONFLICT', message: planned.problem }
        : {
            employeeId,
            status: 'OK',
            message: planned.close ? `Ends ${planned.close.shift.code} on ${addDays(input.effectiveFrom, -1)}.` : null,
          };
      result.employee = planned.employee;
    } else {
      try {
        result = await sequelize.transaction(async (transaction) => {
          const planned = await plan(auth, entity, shift, employeeId, input, transaction);
          if (planned.problem)
            return { employeeId, status: 'CONFLICT', message: planned.problem, employee: planned.employee };
          await apply(auth, entity, shift, planned, input, req, transaction);
          return { employeeId, status: 'SAVED', message: null, employee: planned.employee };
        });
      } catch (error) {
        req.log?.error({ err: error, employeeId }, 'Bulk shift assignment failed for one employee');
        result = { employeeId, status: 'FAILED', message: 'Could not be saved. Try this person again.' };
      }
    }
    results.push({
      employeeId: Number(employeeId),
      employee: result.employee
        ? {
            id: Number(result.employee.id),
            displayName: result.employee.displayName,
            employeeCode: result.employee.employeeCode,
          }
        : null,
      status: result.status,
      message: result.message,
    });
  }
  const count = (status) => results.filter((r) => r.status === status).length;
  return {
    preview: Boolean(input.preview),
    totals: { ok: count('OK'), saved: count('SAVED'), conflict: count('CONFLICT'), failed: count('FAILED') },
    results,
  };
}

async function findAssignment(auth, id, transaction) {
  const row = await EmployeeShiftAssignment.findByPk(id, {
    include: include(),
    transaction,
    lock: transaction.LOCK.UPDATE,
  });
  if (!row) throw new AppError(404, 'NOT_FOUND', 'Shift assignment not found.');
  const entity = await requireEntityAccess(auth, row.entityId);
  const scope = await getEmployeeScope(auth);
  if (!isInScope(scope, row.employeeId)) throw new AppError(404, 'NOT_FOUND', 'Shift assignment not found.');
  return { row, entity };
}

/** Ends an assignment earlier (never later: that could overlap a newer one). History is kept. */
export async function endAssignment(auth, id, { effectiveTo }, req) {
  await sequelize.transaction(async (transaction) => {
    const { row } = await findAssignment(auth, id, transaction);
    if (row.endedAt) throw new AppError(409, 'CANCELLED', 'This assignment was cancelled.');
    if (effectiveTo < row.effectiveFrom) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', [
        { field: 'effectiveTo', message: 'The end date cannot be before the start date.' },
      ]);
    }
    if (row.effectiveTo !== null && row.effectiveTo <= effectiveTo) {
      throw new AppError(409, 'ALREADY_ENDED', 'This assignment already ends on or before that date.');
    }
    const before = row.effectiveTo;
    await row.update({ effectiveTo }, { transaction });
    await recordAudit(
      {
        ...auditContext(req),
        action: 'SHIFT_ASSIGNMENT_ENDED',
        resourceType: 'employee',
        resourceId: row.employeeId,
        oldValue: { assignmentId: Number(row.id), effectiveTo: before },
        newValue: { assignmentId: Number(row.id), effectiveTo },
      },
      transaction,
    );
  });
  return present(await EmployeeShiftAssignment.findByPk(id, { include: include() }));
}

/** Cancels an assignment that has not started yet (kept, marked cancelled). */
export async function cancelAssignment(auth, id, req) {
  await sequelize.transaction(async (transaction) => {
    const { row, entity } = await findAssignment(auth, id, transaction);
    if (row.endedAt) return;
    if (row.effectiveFrom <= localDate(new Date(), entity.timezone)) {
      throw new AppError(409, 'ALREADY_STARTED', 'This assignment has already started. End it instead.');
    }
    await row.update({ endedAt: new Date() }, { transaction });
    await recordAudit(
      {
        ...auditContext(req),
        action: 'SHIFT_ASSIGNMENT_CANCELLED',
        resourceType: 'employee',
        resourceId: row.employeeId,
        oldValue: { assignmentId: Number(row.id), shift: row.shift.code, effectiveFrom: row.effectiveFrom },
      },
      transaction,
    );
  });
  return present(await EmployeeShiftAssignment.findByPk(id, { include: include() }));
}

/**
 * A temporary shift from an approved shift-change request (Stage 12C): the same checks and saving as assigning by
 * hand (inside the caller's transaction), without the approver's own scope — the request was already approved.
 * Throws an AppError with the conflict when the period cannot take the shift.
 */
export async function assignTemporaryForRequest({
  entity,
  shiftId,
  employeeId,
  from,
  to,
  reason,
  actorUserId,
  req,
  transaction,
}) {
  const shift = await loadShift(entity, shiftId);
  const systemAuth = { role: { dataScope: 'ALL' }, user: { id: actorUserId }, employee: { id: null } };
  const input = {
    entityId: entity.id,
    employeeId,
    shiftId,
    assignmentType: 'TEMPORARY',
    effectiveFrom: from,
    effectiveTo: to,
    reason,
  };
  const planned = await plan(systemAuth, entity, shift, employeeId, input, transaction);
  if (planned.problem) throw new AppError(409, 'ASSIGNMENT_CONFLICT', planned.problem);
  return apply(systemAuth, entity, shift, planned, input, req, transaction);
}
