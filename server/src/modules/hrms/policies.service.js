import { Op } from 'sequelize';
import {
  sequelize,
  AttendancePolicy,
  AttendanceStatus,
  Employee,
  EmployeeEntityAssignment,
  Shift,
  ShiftWeekday,
} from '../../database/models/index.js';
import { auditContext, recordAudit } from '../../services/audit.service.js';
import { AppError } from '../../utils/AppError.js';
import { zonedToUtc } from '../../utils/workTime.js';
import { calculateDay, thresholds } from './attendanceEngine.js';
import { policyValues } from './attendance.service.js';
import { requireEntityAccess } from './hrms.service.js';
import { resolveDay } from './schedule.service.js';

/** Attendance policy master and employee overrides (spreadsheet rows 50–54, 57), plus the policy preview (row 58). */

const END = '9999-12-31';
const invalid = (field, message) =>
  new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', [{ field, message }]);

const present = (p) => ({
  id: Number(p.id),
  entityId: Number(p.entityId),
  employee: p.employee
    ? { id: Number(p.employee.id), displayName: p.employee.displayName, employeeCode: p.employee.employeeCode }
    : null,
  ...policyValues(p),
  effectiveFrom: p.effectiveFrom,
  effectiveTo: p.effectiveTo,
  status: p.status,
});
const snapshot = (p) => {
  const { id: _id, employee: _e, ...rest } = present(p);
  return { ...rest, employeeId: p.employeeId ? Number(p.employeeId) : null };
};

export async function listStatuses() {
  const rows = await AttendanceStatus.findAll({ order: [['id', 'ASC']] });
  return rows.map((s) => ({ code: s.code, label: s.label, payCategory: s.payCategory, active: s.active }));
}

export async function listPolicies(auth, { entityId }) {
  const entity = await requireEntityAccess(auth, entityId);
  const rows = await AttendancePolicy.findAll({
    where: { entityId: entity.id },
    include: [{ model: Employee, as: 'employee', attributes: ['id', 'displayName', 'employeeCode'] }],
    order: [
      ['employeeId', 'ASC'],
      ['effectiveFrom', 'DESC'],
    ],
  });
  return rows.map(present);
}

async function findPolicy(auth, id, transaction) {
  const row = await AttendancePolicy.findByPk(id, {
    include: [{ model: Employee, as: 'employee', attributes: ['id', 'displayName', 'employeeCode'] }],
    transaction,
    lock: transaction ? transaction.LOCK.UPDATE : undefined,
  });
  if (!row) throw new AppError(404, 'NOT_FOUND', 'Attendance policy not found.');
  await requireEntityAccess(auth, row.entityId);
  return row;
}

export const getPolicy = async (auth, id) => present(await findPolicy(auth, id));

function checkValues(v) {
  if (v.method === 'FIRST_LAST' && v.breakMethod === 'ACTUAL') {
    throw invalid('breakMethod', 'First IN / last OUT has no breaks between punches: use the fixed break.');
  }
  if (v.fullDayMinutes != null && v.halfDayMinutes != null && v.halfDayMinutes > v.fullDayMinutes) {
    throw invalid('halfDayMinutes', 'The half-day minutes cannot be more than the full-day minutes.');
  }
  if (v.effectiveTo && v.effectiveTo < v.effectiveFrom) {
    throw invalid('effectiveTo', 'The end date cannot be before the start date.');
  }
}

/** Only one active policy per scope (the entity, or one employee) on any date (row 50: one applies). */
async function ensureNoOverlap(v, exceptId, transaction) {
  if (v.status !== 'ACTIVE') return;
  const others = await AttendancePolicy.findAll({
    where: {
      entityId: v.entityId,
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
      `"${clash.name}" already applies from ${clash.effectiveFrom}${clash.effectiveTo ? ` to ${clash.effectiveTo}` : ''}. End it first.`,
      [{ field: 'effectiveFrom', message: 'Overlaps another active policy for the same people.' }],
    );
  }
}

async function checkEmployee(entityId, employeeId, transaction) {
  if (!employeeId) return;
  const member = await EmployeeEntityAssignment.findOne({ where: { entityId, employeeId }, transaction });
  if (!member) throw invalid('employeeId', 'This person is not assigned to the entity.');
}

export async function createPolicy(auth, body, req) {
  const entity = await requireEntityAccess(auth, body.entityId);
  const values = { ...body, entityId: entity.id, status: 'ACTIVE' };
  checkValues(values);
  const id = await sequelize.transaction(async (transaction) => {
    await checkEmployee(entity.id, values.employeeId, transaction);
    await ensureNoOverlap(values, null, transaction);
    const row = await AttendancePolicy.create({ ...values, createdByUserId: auth.user.id }, { transaction });
    await recordAudit(
      {
        ...auditContext(req),
        action: 'ATTENDANCE_POLICY_CREATED',
        resourceType: 'attendance_policy',
        resourceId: row.id,
        newValue: snapshot(row),
        reason: values.employeeId ? 'Employee override' : null,
      },
      transaction,
    );
    return row.id;
  });
  return getPolicy(auth, id);
}

/**
 * Edits a policy. Days already calculated keep the values in their rule snapshot; the change applies to days
 * calculated afterwards. To change rules from a date, end this policy and add a new version.
 */
export async function updatePolicy(auth, id, changes, req) {
  await sequelize.transaction(async (transaction) => {
    const row = await findPolicy(auth, id, transaction);
    const before = snapshot(row);
    const merged = { ...snapshot(row), entityId: Number(row.entityId), ...changes };
    checkValues(merged);
    await ensureNoOverlap(merged, row.id, transaction);
    await row.update(changes, { transaction });
    await recordAudit(
      {
        ...auditContext(req),
        action: 'ATTENDANCE_POLICY_UPDATED',
        resourceType: 'attendance_policy',
        resourceId: row.id,
        oldValue: before,
        newValue: snapshot(row),
      },
      transaction,
    );
  });
  return getPolicy(auth, id);
}

/**
 * Policy preview (row 58): runs the real calculation on sample punches for a shift and date; nothing is saved.
 * Punch times are wall-clock times of the entity ('HH:MM'), `nextDay` for after midnight.
 */
export async function simulate(auth, { entityId, policy, shiftId, date, punches }) {
  const entity = await requireEntityAccess(auth, entityId);
  const shift = await Shift.findByPk(shiftId, { include: [{ model: ShiftWeekday, as: 'weekdays' }] });
  if (!shift || Number(shift.entityId) !== Number(entity.id))
    throw invalid('shiftId', 'Choose a shift of this entity.');
  const values = { ...policyValues(policy), method: policy.method, breakMethod: policy.breakMethod };
  checkValues({ ...values, effectiveFrom: date });

  const data = {
    entity,
    assignments: [
      { employeeId: 0, shiftId: shift.id, assignmentType: 'REGULAR', effectiveFrom: date, effectiveTo: date },
    ],
    shifts: new Map([[Number(shift.id), shift]]),
    holidays: new Map(),
  };
  const day = resolveDay(data, 0, date);
  const nextDay = (d) => {
    const [y, m, dd] = d.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, dd + 1)).toISOString().slice(0, 10);
  };
  const real = punches.map((p) => ({
    type: p.type,
    at: zonedToUtc(p.nextDay ? nextDay(date) : date, p.time, entity.timezone).toISOString(),
  }));
  return {
    day,
    thresholds: thresholds(values, day.timing),
    result: calculateDay({ day, policy: values, punches: real }),
  };
}
