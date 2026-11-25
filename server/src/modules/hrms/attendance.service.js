import { Op } from 'sequelize';
import { AttendanceDay, AttendancePolicy, Entity, LeaveRequest, LeaveRequestDay } from '../../database/models/index.js';
import { AppError } from '../../utils/AppError.js';
import { localDate } from '../../utils/workTime.js';
import { calculateDay, thresholds } from './attendanceEngine.js';
import { loadScheduleData, resolveDay } from './schedule.service.js';

/**
 * The one calculation service for attendance days (spreadsheet row 96). Manual entry, Excel import and (later)
 * biometric punches all come through here, so every source is calculated the same way. Recalculating replaces the
 * derived values of the day; it never adds to them.
 */

const covering = (date) => ({
  status: 'ACTIVE',
  effectiveFrom: { [Op.lte]: date },
  [Op.or]: [{ effectiveTo: null }, { effectiveTo: { [Op.gte]: date } }],
});

/** The policy for an employee-day: an employee override wins over the entity policy (rows 50, 57). */
export async function resolvePolicy(entityId, employeeId, date, { transaction } = {}) {
  const override = await AttendancePolicy.findOne({
    where: { entityId, employeeId, ...covering(date) },
    order: [['effectiveFrom', 'DESC']],
    transaction,
  });
  if (override) return override;
  return AttendancePolicy.findOne({
    where: { entityId, employeeId: null, ...covering(date) },
    order: [['effectiveFrom', 'DESC']],
    transaction,
  });
}

export const policyValues = (policy) => ({
  id: policy.id ? Number(policy.id) : null,
  name: policy.name,
  method: policy.method,
  breakMethod: policy.breakMethod,
  fullDayMinutes: policy.fullDayMinutes ?? null,
  halfDayMinutes: policy.halfDayMinutes ?? null,
  maxBreakMinutes: policy.maxBreakMinutes ?? null,
  graceInMinutes: policy.graceInMinutes ?? 0,
  graceOutMinutes: policy.graceOutMinutes ?? 0,
  overnightWindowMinutes: policy.overnightWindowMinutes ?? 240,
});

/**
 * Calculates one employee-day without saving it.
 * @param {{ entity: object, employeeId: number, date: string, punches: { at: string|Date, type: string }[],
 *           transaction?: object }} input
 */
/**
 * Approved leave of a person on a date (Stage 8D): two approved halves make a full day. Pending, rejected and
 * cancelled leave never counts.
 */
export async function approvedLeaveOn(employeeId, entityId, date, { transaction } = {}) {
  const rows = await LeaveRequestDay.findAll({
    where: { employeeId, leaveDate: date, active: true, units: { [Op.gt]: 0 } },
    include: [
      {
        model: LeaveRequest,
        as: 'request',
        attributes: ['requestNo', 'isPaid', 'entityId'],
        where: { status: 'APPROVED', entityId },
      },
    ],
    transaction,
  });
  if (rows.length === 0) return null;
  const units = Math.min(
    1,
    rows.reduce((sum, r) => sum + r.units, 0),
  );
  return {
    units,
    part: units >= 1 ? 'FULL' : rows[0].part,
    // Paid when the leave is paid; two halves of different kinds pay their own half each.
    isPaid: rows.every((r) => r.request.isPaid),
    paidUnits: rows.reduce((sum, r) => sum + (r.request.isPaid ? r.units : 0), 0),
    requestNo: rows.map((r) => r.request.requestNo).join(', '),
  };
}

export async function calculateEmployeeDay({ entity, employeeId, date, punches, transaction }) {
  const data = await loadScheduleData(entity, [employeeId], date, date);
  const day = resolveDay(data, employeeId, date);
  const leave = await approvedLeaveOn(employeeId, entity.id, date, { transaction });
  const policy = await resolvePolicy(entity.id, employeeId, date, { transaction });
  if (!policy && leave?.units >= 1) {
    // A full day of leave needs no attendance rules.
    return { day, policy: null, leave, result: calculateDay({ day, policy: policyValues({}), punches, leave }) };
  }
  if (!policy) {
    return {
      day,
      policy: null,
      result: {
        ...calculateDay({ day: { ...day, dayType: 'NO_SHIFT' }, policy: policyValues({}), punches }),
        statusCode: 'PENDING',
        payableUnits: 0,
        needsReview: true,
        reviewReason: 'No attendance policy applies to this day.',
      },
    };
  }
  return { day, policy, leave, result: calculateDay({ day, policy: policyValues(policy), punches, leave }) };
}

/** What the day was calculated with, saved on the row so later rule changes never rewrite history (row 96). */
const snapshotOf = ({ day, policy, leave }) => ({
  dayType: day.dayType,
  leave: leave ?? null,
  shiftSource: day.source,
  shift: day.shift,
  timing: day.timing,
  holiday: day.holiday,
  policy: policy ? { ...policyValues(policy), thresholds: thresholds(policyValues(policy), day.timing) } : null,
});

export const DERIVED = [
  'shiftId',
  'policyId',
  'scheduledStartAt',
  'scheduledEndAt',
  'effectiveInAt',
  'effectiveOutAt',
  'breakMinutes',
  'expectedMinutes',
  'workedMinutes',
  'lateMinutes',
  'lateApplicableMinutes',
  'earlyMinutes',
  'earlyApplicableMinutes',
  'shortMinutes',
  'payableUnits',
  'statusCode',
  'needsReview',
  'reviewReason',
];

export const presentDay = (row) => ({
  id: Number(row.id),
  employeeId: Number(row.employeeId),
  entityId: Number(row.entityId),
  attendanceDate: row.attendanceDate,
  ...Object.fromEntries(
    DERIVED.map((key) => {
      const value = row[key];
      if (value instanceof Date) return [key, value.toISOString()];
      if (key === 'shiftId' || key === 'policyId') return [key, value == null ? null : Number(value)];
      return [key, value];
    }),
  ),
  hasManualOverride: row.hasManualOverride,
  ruleSnapshot: row.ruleSnapshotJson,
  calculatedAt: row.calculatedAt,
  rowVersion: row.rowVersion,
});

/**
 * Calculates and saves one employee-day (insert or replace). Days after today in the entity's time zone are never
 * calculated. Returns the saved row and the values before and after, for the revision history (7D).
 * @param {{ entityId: number, employeeId: number, date: string, punches: object[], transaction: object,
 *           manualOverride?: boolean }} input
 */
export async function recalculateDay({ entityId, employeeId, date, punches, transaction, manualOverride }) {
  const entity = await Entity.findByPk(entityId, { transaction });
  if (!entity) throw new AppError(404, 'NOT_FOUND', 'Entity not found.');
  if (date > localDate(new Date(), entity.timezone)) {
    throw new AppError(400, 'FUTURE_DATE', 'Attendance cannot be calculated for a future date.');
  }
  const calc = await calculateEmployeeDay({ entity, employeeId, date, punches, transaction });
  const values = {
    shiftId: calc.day.shift?.id ?? null,
    policyId: calc.policy ? calc.policy.id : null,
    scheduledStartAt: calc.day.timing ? new Date(calc.day.timing.startAt) : null,
    scheduledEndAt: calc.day.timing ? new Date(calc.day.timing.endAt) : null,
    ...calc.result,
    leave: undefined,
    effectiveInAt: calc.result.effectiveInAt ? new Date(calc.result.effectiveInAt) : null,
    effectiveOutAt: calc.result.effectiveOutAt ? new Date(calc.result.effectiveOutAt) : null,
    reviewReason: calc.result.reviewReason ? calc.result.reviewReason.slice(0, 500) : null,
    ruleSnapshotJson: snapshotOf(calc),
    calculatedAt: new Date(),
  };

  const existing = await AttendanceDay.findOne({
    where: { employeeId, entityId, attendanceDate: date },
    transaction,
    lock: transaction.LOCK.UPDATE,
  });
  const before = existing ? presentDay(existing) : null;
  let row;
  if (existing) {
    row = await existing.update(
      {
        ...values,
        ...(manualOverride === undefined ? {} : { hasManualOverride: manualOverride }),
        rowVersion: existing.rowVersion + 1,
      },
      { transaction },
    );
  } else {
    row = await AttendanceDay.create(
      { employeeId, entityId, attendanceDate: date, hasManualOverride: Boolean(manualOverride), ...values },
      { transaction },
    );
  }
  return { row, before, after: presentDay(row) };
}
