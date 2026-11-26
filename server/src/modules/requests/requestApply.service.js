import { Op } from 'sequelize';
import {
  sequelize,
  Employee,
  Entity,
  HrRequest,
  HrRequestAction,
  LeaveLedgerEntry,
  LeaveType,
  RequestType,
} from '../../database/models/index.js';
import { auditContext, recordAudit } from '../../services/audit.service.js';
import { getEmployeeScope } from '../../services/scope.service.js';
import { AppError } from '../../utils/AppError.js';
import { activePunches, toInstant, writeDayPunches } from '../hrms/attendanceDays.service.js';
import { assignTemporaryForRequest } from '../hrms/shiftAssignments.service.js';

/**
 * Stage 12C — applying an approved request (rows 123, 124):
 *   REGULARIZATION → the requested IN / OUT become MANUAL punches (earlier punches voided and kept as evidence), the
 *                    day is recalculated — the same path as a correction by hand; a locked month is refused
 *   SHIFT_CHANGE   → a TEMPORARY shift assignment for the dates (same overlap checks as assigning by hand)
 *   COMP_OFF       → a leave credit (ADJUSTMENT) to the entity's leave type with code COMP_OFF
 *   OVERTIME       → recorded only (decision 2); the monthly overtime report adds it up
 *   GENERAL        → recorded only
 * A failure never undoes the approval: the request stays APPROVED with an APPLY_FAILED entry saying why, and an Admin
 * can apply it again once the cause is fixed.
 */

export const COMP_OFF_LEAVE_CODE = 'COMP_OFF';

/** The punches after a regularization: the requested IN replaces the first punch, the requested OUT the last. */
function regularizedPunches(entity, request, current) {
  const d = request.detailsJson ?? {};
  const list = current.map((p) => ({ at: p.punchAt, type: p.punchType }));
  if (d.inTime) {
    if (list.length) list.shift();
    list.unshift({ at: toInstant(entity, request.fromDate, { time: d.inTime }), type: 'IN' });
  }
  if (d.outTime) {
    if (list.length >= 2) list.pop(); // a lone IN stays; the last of two or more punches is replaced
    list.push({ at: toInstant(entity, request.fromDate, { time: d.outTime, nextDay: d.outNextDay }), type: 'OUT' });
  }
  return list;
}

async function applyKind({ request, type, entity, actorUserId, req, transaction }) {
  const reason = `${request.requestNo} ${type.name.toLowerCase()} approved: ${request.reason}`.slice(0, 500);
  switch (type.kind) {
    case 'REGULARIZATION': {
      const current = await activePunches(request.employeeId, entity.id, request.fromDate, transaction);
      const wanted = regularizedPunches(entity, request, current);
      const day = await writeDayPunches({
        entity,
        employeeId: request.employeeId,
        date: request.fromDate,
        wanted,
        reason,
        actorUserId,
        req,
        transaction,
      });
      return { summary: `Attendance of ${request.fromDate} corrected: ${day.statusCode}.`, statusCode: day.statusCode };
    }
    case 'SHIFT_CHANGE': {
      const created = await assignTemporaryForRequest({
        entity,
        shiftId: request.detailsJson?.shiftId,
        employeeId: request.employeeId,
        from: request.fromDate,
        to: request.toDate,
        reason,
        actorUserId,
        req,
        transaction,
      });
      return { summary: 'Temporary shift assigned.', assignmentId: Number(created.id) };
    }
    case 'COMP_OFF': {
      const leaveType = await LeaveType.findOne({
        where: { entityId: entity.id, code: COMP_OFF_LEAVE_CODE, status: 'ACTIVE' },
        transaction,
      });
      if (!leaveType) {
        throw new AppError(
          409,
          'NO_COMP_OFF_TYPE',
          `${entity.code} has no active leave type with code ${COMP_OFF_LEAVE_CODE}. Add it in Leave setup, then apply again.`,
        );
      }
      const units = Number(request.detailsJson?.days ?? 1);
      await LeaveLedgerEntry.create(
        {
          employeeId: request.employeeId,
          entityId: entity.id,
          leaveTypeId: leaveType.id,
          entryType: 'ADJUSTMENT',
          units,
          effectiveDate: request.fromDate,
          reason,
          createdByUserId: actorUserId,
        },
        { transaction },
      );
      await recordAudit(
        {
          ...auditContext(req),
          action: 'LEAVE_BALANCE_ADJUSTED',
          resourceType: 'employee',
          resourceId: request.employeeId,
          newValue: { leaveType: leaveType.code, units, from: request.requestNo },
          reason,
        },
        transaction,
      );
      return { summary: `${units} day(s) of ${leaveType.name} credited.`, units, leaveTypeId: Number(leaveType.id) };
    }
    case 'OVERTIME':
      return { summary: `${request.detailsJson?.minutes} overtime minutes recorded.` };
    default:
      return { summary: 'Recorded.' };
  }
}

/**
 * Applies an approved request (right after the last approval, or again by an Admin). Returns { applied, message }.
 * Never throws for a business reason: the failure is written to the request's history instead.
 */
export async function applyRequest(requestId, actorUserId, req) {
  const request = await HrRequest.findByPk(requestId);
  if (!request || request.status !== 'APPROVED')
    throw new AppError(409, 'WRONG_STATE', 'Only an approved request can be applied.');
  if (request.appliedAt) throw new AppError(409, 'WRONG_STATE', 'This request has already been applied.');
  const type = await RequestType.findByPk(request.requestTypeId);
  const entity = await Entity.findByPk(request.entityId);
  try {
    const result = await sequelize.transaction(async (transaction) => {
      await HrRequest.findByPk(request.id, { transaction, lock: transaction.LOCK.UPDATE });
      const outcome = await applyKind({ request, type, entity, actorUserId, req, transaction });
      await request.update({ appliedAt: new Date(), applyResultJson: outcome }, { transaction });
      await HrRequestAction.create(
        { requestId: request.id, action: 'APPLIED', actorUserId, remark: outcome.summary },
        { transaction },
      );
      return outcome;
    });
    return { applied: true, message: result.summary };
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    await request.update({ applyResultJson: { error: error.message } });
    await HrRequestAction.create({
      requestId: request.id,
      action: 'APPLY_FAILED',
      actorUserId,
      remark: error.message.slice(0, 1000),
    });
    return { applied: false, message: error.message };
  }
}

/** The approved overtime of a month per person in scope (decision 2: recorded, not paid yet). */
export async function overtimeReport(auth, { entityId, month }) {
  const scope = await getEmployeeScope(auth);
  const from = `${month}-01`;
  const [y, m] = month.split('-').map(Number);
  const to = `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;
  const rows = await HrRequest.findAll({
    where: {
      entityId,
      status: 'APPROVED',
      fromDate: { [Op.between]: [from, to] },
      ...(scope.all ? {} : { employeeId: scope.employeeIds }),
    },
    include: [
      { model: RequestType, as: 'requestType', where: { kind: 'OVERTIME' }, attributes: [] },
      { model: Employee, as: 'employee', attributes: ['id', 'displayName', 'employeeCode'] },
    ],
    order: [['fromDate', 'ASC']],
  });
  const people = new Map();
  for (const r of rows) {
    const key = Number(r.employeeId);
    const p = people.get(key) ?? {
      employee: { id: key, displayName: r.employee.displayName, employeeCode: r.employee.employeeCode },
      minutes: 0,
      days: [],
    };
    const minutes = Number(r.detailsJson?.minutes ?? 0);
    p.minutes += minutes;
    p.days.push({ date: r.fromDate, minutes, requestNo: r.requestNo, requestId: Number(r.id) });
    people.set(key, p);
  }
  const list = [...people.values()].sort((a, b) => a.employee.displayName.localeCompare(b.employee.displayName));
  return { month, from, to, totalMinutes: list.reduce((s, p) => s + p.minutes, 0), people: list };
}
