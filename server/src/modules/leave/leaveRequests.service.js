import { Op } from 'sequelize';
import {
  sequelize,
  Employee,
  EmployeeEntityAssignment,
  Entity,
  LeaveLedgerEntry,
  LeaveRequest,
  LeaveRequestAttachment,
  LeaveRequestDay,
  LeaveRequestHistory,
  LeaveType,
  User,
} from '../../database/models/index.js';
import { auditContext, recordAudit } from '../../services/audit.service.js';
import { getEmployeeScope, isInScope } from '../../services/scope.service.js';
import { checkFile } from '../../services/attachments/fileTypes.js';
import { removeFile, saveFile } from '../../services/attachments/storage.js';
import { AppError } from '../../utils/AppError.js';
import { datesBetween, daysBetween, localDate } from '../../utils/workTime.js';
import { requireEntityAccess } from '../hrms/hrms.service.js';
import { loadScheduleData, resolveDay } from '../hrms/schedule.service.js';
import { recalcWithRevision } from '../hrms/attendanceDays.service.js';
import { assertMonthOpen } from '../hrms/monthLock.js';
import { yearTotals } from './leaveBalances.service.js';
import { resolveLeavePolicy } from './leaveSetup.service.js';

/**
 * Leave requests (spreadsheet rows 117–119, 134): apply for full or half days, approve / reject, cancel, with the
 * balance reserved while pending, a USE entry when approved and a REVERSAL when an approved leave is cancelled.
 * Approvers (decision 4): the person's reporting manager (`leave_requests.approve`) or HR with
 * `leave_requests.approve_all` inside their data scope; never one's own leave.
 */

const MAX_DAYS = 62;
const round2 = (n) => Math.round(n * 100) / 100;
const notFound = () => new AppError(404, 'NOT_FOUND', 'Leave request not found.');
const invalid = (field, message) =>
  new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', [{ field, message }]);
const covers = (row, date) => row.effectiveFrom <= date && (row.effectiveTo === null || row.effectiveTo >= date);

/** Two parts of the same day clash unless one is the first half and the other the second half. */
const clash = (a, b) => a === 'FULL' || b === 'FULL' || a === b;

/** The days of a request, from the person's schedule: workdays count, weekly offs / holidays only if the type says. */
async function buildDays(entity, employeeId, type, { fromDate, toDate, fromPart, toPart }, transaction) {
  const memberships = await EmployeeEntityAssignment.findAll({
    where: { employeeId, entityId: entity.id },
    transaction,
  });
  const data = await loadScheduleData(entity, [employeeId], fromDate, toDate);
  return datesBetween(fromDate, toDate).map((date) => {
    if (!memberships.some((m) => covers(m, date))) {
      throw new AppError(409, 'NOT_IN_ENTITY', `You are not assigned to ${entity.code} on ${date}.`);
    }
    const part =
      date === fromDate && fromPart === 'SECOND_HALF'
        ? 'SECOND_HALF'
        : date === toDate && toPart === 'FIRST_HALF'
          ? 'FIRST_HALF'
          : 'FULL';
    const { dayType, holiday } = resolveDay(data, employeeId, date);
    const counts = type.countsNonWorkingDays || dayType === 'WORKDAY' || dayType === 'NO_SHIFT';
    return { date, part, dayType, holiday: holiday?.name ?? null, units: counts ? (part === 'FULL' ? 1 : 0.5) : 0 };
  });
}

/** Balance of the year minus what pending requests already reserve (row 116: pending is reserved). */
async function available(entityId, employeeId, leaveTypeId, year, { transaction, exceptRequestId } = {}) {
  const balance =
    (await yearTotals(entityId, [employeeId], year, { transaction })).get(`${employeeId}|${leaveTypeId}`)?.balance ?? 0;
  const pending = await LeaveRequest.sum('units', {
    where: {
      employeeId,
      leaveTypeId,
      status: 'PENDING',
      fromDate: { [Op.between]: [`${year}-01-01`, `${year}-12-31`] },
      ...(exceptRequestId ? { id: { [Op.ne]: exceptRequestId } } : {}),
    },
    transaction,
  });
  return { balance, pending: round2(Number(pending ?? 0)), available: round2(balance - Number(pending ?? 0)) };
}

/** Row 98 / 8D: leave may not change the days of an approved or locked attendance month. */
async function assertDaysOpen(entityId, dates, transaction) {
  for (const month of new Set(dates.map((d) => d.slice(0, 7)))) {
    await assertMonthOpen(entityId, `${month}-01`, transaction);
  }
}

/**
 * Stage 8D: recalculates the attendance of the leave's days up to today, so approving or cancelling leave shows at
 * once (later days pick the leave up when they are calculated). Runs inside the decision's transaction.
 */
async function syncAttendance(request, note, req, transaction) {
  const today = await todayOf(request.entityId, transaction);
  const leaveDays = await LeaveRequestDay.findAll({ where: { leaveRequestId: request.id }, transaction });
  for (const d of leaveDays) {
    if (Number(d.units) === 0 || d.leaveDate > today) continue;
    await recalcWithRevision({
      entityId: Number(request.entityId),
      employeeId: Number(request.employeeId),
      date: d.leaveDate,
      action: 'RECALCULATE',
      reason: `${request.requestNo} ${note}`,
      req,
      transaction,
    });
  }
}

/** Everything about an application, checked; used by the preview and by apply. */
async function evaluate(auth, body, transaction) {
  const entity = await requireEntityAccess(auth, body.entityId);
  const employeeId = Number(auth.employee.id);
  const type = await LeaveType.findByPk(body.leaveTypeId, { transaction });
  if (!type || Number(type.entityId) !== Number(entity.id) || type.status !== 'ACTIVE') {
    throw invalid('leaveTypeId', 'Choose a leave type of this entity.');
  }
  const { fromDate, toDate, fromPart, toPart } = body;
  if (toDate < fromDate) throw invalid('toDate', 'The last day cannot be before the first day.');
  if (fromDate.slice(0, 4) !== toDate.slice(0, 4)) {
    throw invalid('toDate', 'A leave cannot cross into the next year: apply for each year separately.');
  }
  if (daysBetween(fromDate, toDate) >= MAX_DAYS) throw invalid('toDate', `Apply for at most ${MAX_DAYS} days at once.`);
  if ((fromPart !== 'FULL' || toPart !== 'FULL') && !type.allowsHalfDay) {
    throw invalid('fromPart', `${type.name} cannot be taken as half days.`);
  }
  if (fromDate === toDate && fromPart === 'SECOND_HALF' && toPart === 'FIRST_HALF') {
    throw invalid('toPart', 'For one day, choose the first half or the second half, not both.');
  }

  const policy = await resolveLeavePolicy(type.id, employeeId, fromDate, { transaction });
  if (policy?.minServiceDays) {
    const first = await EmployeeEntityAssignment.min('effectiveFrom', {
      where: { employeeId, entityId: entity.id },
      transaction,
    });
    if (!first || daysBetween(first, fromDate) < policy.minServiceDays) {
      throw new AppError(
        409,
        'NOT_ELIGIBLE',
        `${type.name} can be taken after ${policy.minServiceDays} days of service.`,
      );
    }
  }

  const days = await buildDays(entity, employeeId, type, body, transaction);
  const units = round2(days.reduce((s, d) => s + d.units, 0));
  const year = Number(fromDate.slice(0, 4));
  const funds = await available(entity.id, employeeId, type.id, year, { transaction });
  return {
    entity,
    type,
    employeeId,
    days,
    units,
    isPaid: policy?.isPaidOverride ?? type.isPaid,
    funds,
    enough: type.allowNegativeBalance || funds.available >= units,
  };
}

const presentDays = (days) =>
  days.map((d) => ({ date: d.date, part: d.part, dayType: d.dayType, holiday: d.holiday, units: d.units }));

/** What applying would give, without saving (the form shows it before submitting). */
export async function previewRequest(auth, body) {
  const e = await evaluate(auth, body);
  return {
    units: e.units,
    isPaid: e.isPaid,
    balance: e.funds.balance,
    pending: e.funds.pending,
    available: e.funds.available,
    enough: e.enough,
    days: presentDays(e.days),
  };
}

const history = (requestId, fromStatus, toStatus, actorUserId, remark, transaction) =>
  LeaveRequestHistory.create(
    { leaveRequestId: requestId, fromStatus, toStatus, actorUserId, remark: remark ?? null },
    { transaction },
  );

/** Apply for own leave (rows 117, 134). The units are reserved until the request is decided. */
export async function applyRequest(auth, body, req) {
  const id = await sequelize.transaction(async (transaction) => {
    // One application at a time per person: the overlap and balance checks cannot be raced.
    await Employee.findByPk(auth.employee.id, { transaction, lock: transaction.LOCK.UPDATE });
    const e = await evaluate(auth, body, transaction);
    if (e.units <= 0) {
      throw new AppError(
        409,
        'NO_LEAVE_DAYS',
        'These dates have no days that count as leave (weekly offs or holidays).',
      );
    }
    const taken = await LeaveRequestDay.findAll({
      where: { employeeId: e.employeeId, active: true, leaveDate: { [Op.between]: [body.fromDate, body.toDate] } },
      include: [{ model: LeaveRequest, as: 'request', attributes: ['requestNo'] }],
      transaction,
    });
    const overlap = taken.find((t) =>
      e.days.some((d) => d.date === t.leaveDate && d.units > 0 && clash(d.part, t.part)),
    );
    if (overlap) {
      throw new AppError(
        409,
        'LEAVE_OVERLAP',
        `You already have leave on ${overlap.leaveDate} (${overlap.request.requestNo}).`,
      );
    }
    await assertDaysOpen(
      e.entity.id,
      e.days.filter((d) => d.units > 0).map((d) => d.date),
      transaction,
    );
    if (!e.enough) {
      throw new AppError(
        409,
        'INSUFFICIENT_BALANCE',
        `Not enough ${e.type.name}: ${e.units} day(s) asked, ${e.funds.available} available.`,
      );
    }
    const request = await LeaveRequest.create(
      {
        requestNo: `TMP-${Date.now()}-${e.employeeId}`.slice(0, 20),
        employeeId: e.employeeId,
        entityId: e.entity.id,
        leaveTypeId: e.type.id,
        fromDate: body.fromDate,
        toDate: body.toDate,
        fromPart: body.fromPart,
        toPart: body.toPart,
        units: e.units,
        isPaid: e.isPaid,
        reason: body.reason,
        status: 'PENDING',
      },
      { transaction },
    );
    await request.update({ requestNo: `LV-${String(request.id).padStart(6, '0')}` }, { transaction });
    await LeaveRequestDay.bulkCreate(
      e.days.map((d) => ({
        leaveRequestId: request.id,
        employeeId: e.employeeId,
        leaveDate: d.date,
        part: d.part,
        units: d.units,
      })),
      { transaction },
    );
    await history(request.id, null, 'PENDING', auth.user.id, null, transaction);
    await recordAudit(
      {
        ...auditContext(req),
        action: 'LEAVE_APPLIED',
        resourceType: 'leave_request',
        resourceId: request.id,
        newValue: { type: e.type.code, fromDate: body.fromDate, toDate: body.toDate, units: e.units },
      },
      transaction,
    );
    return request.id;
  });
  return getRequest(auth, id);
}

/** May this user decide (approve / reject) the request? Never their own. */
async function canDecide(auth, request) {
  if (Number(request.employeeId) === Number(auth.employee.id)) return false;
  if (auth.permissions.has('leave_requests.approve_all')) {
    return isInScope(await getEmployeeScope(auth), request.employeeId);
  }
  if (auth.permissions.has('leave_requests.approve')) {
    const employee =
      request.employee ?? (await Employee.findByPk(request.employeeId, { attributes: ['managerEmployeeId'] }));
    return Number(employee.managerEmployeeId) === Number(auth.employee.id);
  }
  return false;
}

async function canSee(auth, request) {
  if (Number(request.employeeId) === Number(auth.employee.id)) return true;
  if (await canDecide(auth, request)) return true;
  if (!auth.permissions.has('leave_requests.view_team')) return false;
  return isInScope(await getEmployeeScope(auth), request.employeeId);
}

async function loadForChange(auth, id, transaction) {
  // Locked without joins: "FOR UPDATE OF <table>" is MySQL-8-only (not MariaDB 10.4).
  const request = await LeaveRequest.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
  if (!request || !(await canSee(auth, request))) throw notFound();
  return request;
}

/** Today in the request's entity time zone. */
const todayOf = async (entityId, transaction) => {
  const entity = await Entity.findByPk(entityId, { attributes: ['timezone'], transaction });
  return localDate(new Date(), entity?.timezone ?? 'UTC');
};

/** Approve or reject (row 118). Approving turns the reservation into a USE entry in the ledger. */
export async function decideRequest(auth, id, { decision, remark }, req) {
  await sequelize.transaction(async (transaction) => {
    const request = await loadForChange(auth, id, transaction);
    if (!(await canDecide(auth, request))) {
      throw new AppError(403, 'FORBIDDEN', 'You cannot decide this leave request.');
    }
    if (request.status !== 'PENDING') throw new AppError(409, 'WRONG_STATE', 'This request is no longer pending.');
    const type = await LeaveType.findByPk(request.leaveTypeId, { transaction });
    if (decision === 'APPROVE') {
      await assertDaysOpen(request.entityId, datesBetween(request.fromDate, request.toDate), transaction);
      // The balance may have changed since applying (e.g. an adjustment): check again, without this request.
      const funds = await available(
        request.entityId,
        request.employeeId,
        type.id,
        Number(request.fromDate.slice(0, 4)),
        {
          transaction,
          exceptRequestId: request.id,
        },
      );
      if (!type.allowNegativeBalance && funds.available < request.units) {
        throw new AppError(
          409,
          'INSUFFICIENT_BALANCE',
          `Not enough ${type.name} any more: ${request.units} day(s) asked, ${funds.available} available.`,
        );
      }
      await LeaveLedgerEntry.create(
        {
          employeeId: request.employeeId,
          entityId: request.entityId,
          leaveTypeId: type.id,
          entryType: 'USE',
          units: -request.units,
          effectiveDate: request.fromDate,
          leaveRequestId: request.id,
          reason: `${request.requestNo}${remark ? `: ${remark}` : ''}`.slice(0, 500),
          createdByUserId: auth.user.id,
        },
        { transaction },
      );
    } else {
      await LeaveRequestDay.update({ active: false }, { where: { leaveRequestId: request.id }, transaction });
    }
    const to = decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';
    await request.update(
      {
        status: to,
        approverUserId: auth.user.id,
        decidedAt: new Date(),
        decisionRemark: remark ?? null,
        rowVersion: request.rowVersion + 1,
      },
      { transaction },
    );
    await history(request.id, 'PENDING', to, auth.user.id, remark, transaction);
    if (to === 'APPROVED') await syncAttendance(request, 'approved', req, transaction);
    await recordAudit(
      {
        ...auditContext(req),
        action: decision === 'APPROVE' ? 'LEAVE_APPROVED' : 'LEAVE_REJECTED',
        resourceType: 'leave_request',
        resourceId: request.id,
        newValue: { requestNo: request.requestNo, units: request.units },
        reason: remark ?? null,
      },
      transaction,
    );
  });
  return getRequest(auth, id);
}

/**
 * Cancel (row 119). The applicant: while pending, or approved leave that has not started. An approver: any
 * approved or pending request they may decide. Approved leave gives its days back with a REVERSAL entry.
 */
export async function cancelRequest(auth, id, { reason }, req) {
  await sequelize.transaction(async (transaction) => {
    const request = await loadForChange(auth, id, transaction);
    if (!['PENDING', 'APPROVED'].includes(request.status)) {
      throw new AppError(409, 'WRONG_STATE', 'Only a pending or approved request can be cancelled.');
    }
    const own = Number(request.employeeId) === Number(auth.employee.id);
    const today = await todayOf(request.entityId, transaction);
    const allowed = own
      ? auth.permissions.has('leave_requests.apply') && (request.status === 'PENDING' || request.fromDate > today)
      : await canDecide(auth, request);
    if (!allowed) {
      throw new AppError(
        403,
        'FORBIDDEN',
        own
          ? 'Leave that has started can only be cancelled by your approver or HR.'
          : 'You cannot cancel this request.',
      );
    }
    if (request.status === 'APPROVED') {
      await assertDaysOpen(request.entityId, datesBetween(request.fromDate, request.toDate), transaction);
      await LeaveLedgerEntry.create(
        {
          employeeId: request.employeeId,
          entityId: request.entityId,
          leaveTypeId: request.leaveTypeId,
          entryType: 'REVERSAL',
          units: request.units,
          effectiveDate: request.fromDate,
          leaveRequestId: request.id,
          reason: `${request.requestNo} cancelled: ${reason}`.slice(0, 500),
          createdByUserId: auth.user.id,
        },
        { transaction },
      );
    }
    await LeaveRequestDay.update({ active: false }, { where: { leaveRequestId: request.id }, transaction });
    const from = request.status;
    await request.update(
      { status: 'CANCELLED', cancelledAt: new Date(), cancelReason: reason, rowVersion: request.rowVersion + 1 },
      { transaction },
    );
    await history(request.id, from, 'CANCELLED', auth.user.id, reason, transaction);
    if (from === 'APPROVED') await syncAttendance(request, 'cancelled', req, transaction);
    await recordAudit(
      {
        ...auditContext(req),
        action: 'LEAVE_CANCELLED',
        resourceType: 'leave_request',
        resourceId: request.id,
        oldValue: { status: from },
        newValue: { requestNo: request.requestNo, units: request.units },
        reason,
      },
      transaction,
    );
  });
  return getRequest(auth, id);
}

/* ---------------- Reading ---------------- */

const userName = (as) => ({
  model: User,
  as,
  attributes: ['id'],
  include: [{ model: Employee, as: 'employee', attributes: ['displayName'] }],
});

const presentRequest = (r) => ({
  id: Number(r.id),
  requestNo: r.requestNo,
  employee: r.employee
    ? { id: Number(r.employee.id), displayName: r.employee.displayName, employeeCode: r.employee.employeeCode }
    : { id: Number(r.employeeId) },
  entityId: Number(r.entityId),
  leaveType: r.leaveType ? { id: Number(r.leaveType.id), code: r.leaveType.code, name: r.leaveType.name } : null,
  fromDate: r.fromDate,
  toDate: r.toDate,
  fromPart: r.fromPart,
  toPart: r.toPart,
  units: r.units,
  isPaid: r.isPaid,
  reason: r.reason,
  status: r.status,
  approver: r.approver?.employee?.displayName ?? null,
  decidedAt: r.decidedAt,
  decisionRemark: r.decisionRemark,
  cancelledAt: r.cancelledAt,
  cancelReason: r.cancelReason,
  createdAt: r.createdAt,
});

const listInclude = () => [
  { model: Employee, as: 'employee', attributes: ['id', 'displayName', 'employeeCode', 'managerEmployeeId'] },
  { model: LeaveType, as: 'leaveType', attributes: ['id', 'code', 'name'] },
  userName('approver'),
];

export async function getRequest(auth, id) {
  const request = await LeaveRequest.findByPk(id, { include: listInclude() });
  if (!request || !(await canSee(auth, request))) throw notFound();
  const [days, events, files] = await Promise.all([
    LeaveRequestDay.findAll({ where: { leaveRequestId: request.id }, order: [['leaveDate', 'ASC']] }),
    LeaveRequestHistory.findAll({
      where: { leaveRequestId: request.id },
      include: [userName('actor')],
      order: [['id', 'ASC']],
    }),
    LeaveRequestAttachment.findAll({
      where: { leaveRequestId: request.id, deletedAt: null },
      include: [userName('uploadedBy')],
      order: [['id', 'ASC']],
    }),
  ]);
  const own = Number(request.employeeId) === Number(auth.employee.id);
  const decider = await canDecide(auth, request);
  const today = await todayOf(request.entityId);
  return {
    ...presentRequest(request),
    days: days.map((d) => ({ date: d.leaveDate, part: d.part, units: d.units, active: d.active })),
    history: events.map((h) => ({
      fromStatus: h.fromStatus,
      toStatus: h.toStatus,
      actor: h.actor?.employee?.displayName ?? null,
      remark: h.remark,
      createdAt: h.createdAt,
    })),
    attachments: files.map((f) => ({
      id: Number(f.id),
      name: f.originalName,
      mimeType: f.mimeType,
      byteSize: f.byteSize,
      uploadedBy: f.uploadedBy?.employee?.displayName ?? null,
      createdAt: f.createdAt,
      canRemove: own && request.status === 'PENDING' && Number(f.uploadedByUserId) === Number(auth.user.id),
    })),
    can: {
      decide: decider && request.status === 'PENDING',
      cancel:
        ['PENDING', 'APPROVED'].includes(request.status) &&
        (own ? request.status === 'PENDING' || request.fromDate > today : decider),
      attach: own && request.status === 'PENDING',
    },
  };
}

/** My requests (row 134): newest first, with my balances alongside on the page. */
export async function listMine(auth, { entityId, year }) {
  const entity = await requireEntityAccess(auth, entityId);
  const rows = await LeaveRequest.findAll({
    where: {
      employeeId: auth.employee.id,
      entityId: entity.id,
      fromDate: { [Op.between]: [`${year}-01-01`, `${year}-12-31`] },
    },
    include: listInclude(),
    order: [['fromDate', 'DESC']],
  });
  return rows.map(presentRequest);
}

/** Pending requests this user may decide (row 125's inbox, for leave). */
export async function listApprovals(auth, { entityId }) {
  const entity = await requireEntityAccess(auth, entityId);
  const rows = await LeaveRequest.findAll({
    where: {
      entityId: entity.id,
      status: 'PENDING',
      employeeId: { [Op.ne]: auth.employee.id },
      '$employee.status$': 'ACTIVE', // inactive people are not shown (2026-12-02)
    },
    include: listInclude(),
    order: [['fromDate', 'ASC']],
  });
  const mine = [];
  for (const r of rows) if (await canDecide(auth, r)) mine.push(presentRequest(r));
  return mine;
}

/** Requests of people in scope (row 121), filtered by status and period. */
export async function listTeam(auth, { entityId, status, from, to }) {
  const entity = await requireEntityAccess(auth, entityId);
  const scope = await getEmployeeScope(auth);
  const rows = await LeaveRequest.findAll({
    where: {
      entityId: entity.id,
      ...(scope.all ? {} : { employeeId: scope.employeeIds }),
      ...(status ? { status } : {}),
      fromDate: { [Op.lte]: to },
      toDate: { [Op.gte]: from },
    },
    include: listInclude(),
    order: [['fromDate', 'ASC']],
    limit: 1000,
  });
  return rows.map(presentRequest);
}

/* ---------------- Attachments (decision 3) ---------------- */

/** The applicant adds files while the request is pending; checked by name and content like task files. */
export async function addAttachment(auth, id, upload, req) {
  const request = await LeaveRequest.findByPk(id);
  if (!request || !(await canSee(auth, request))) throw notFound();
  if (Number(request.employeeId) !== Number(auth.employee.id) || request.status !== 'PENDING') {
    throw new AppError(409, 'WRONG_STATE', 'Files can be added by the applicant while the request is pending.');
  }
  const { mimeType, name } = await checkFile(upload.buffer, upload.originalname);
  const stored = await saveFile(upload.buffer);
  try {
    await sequelize.transaction(async (transaction) => {
      await LeaveRequestAttachment.create(
        {
          leaveRequestId: request.id,
          uploadedByUserId: auth.user.id,
          storageKey: stored.storageKey,
          originalName: name,
          mimeType,
          byteSize: upload.buffer.length,
          checksum: stored.checksum,
        },
        { transaction },
      );
      await recordAudit(
        {
          ...auditContext(req),
          action: 'LEAVE_FILE_ADDED',
          resourceType: 'leave_request',
          resourceId: request.id,
          newValue: { file: name, byteSize: upload.buffer.length },
        },
        transaction,
      );
    });
  } catch (error) {
    await removeFile(stored.storageKey).catch(() => {});
    throw error;
  }
  return getRequest(auth, id);
}

/** The file of a request the user may see. */
export async function findAttachment(auth, id, fileId) {
  const request = await LeaveRequest.findByPk(id);
  if (!request || !(await canSee(auth, request))) throw notFound();
  const file = await LeaveRequestAttachment.findOne({
    where: { id: fileId, leaveRequestId: request.id, deletedAt: null },
  });
  if (!file) throw new AppError(404, 'NOT_FOUND', 'File not found.');
  return file;
}

/** The uploader removes their file while the request is pending (hidden, kept for the record). */
export async function removeAttachment(auth, id, fileId, req) {
  const file = await findAttachment(auth, id, fileId);
  const request = await LeaveRequest.findByPk(id);
  if (Number(file.uploadedByUserId) !== Number(auth.user.id) || request.status !== 'PENDING') {
    throw new AppError(409, 'WRONG_STATE', 'Only your own file, while the request is pending, can be removed.');
  }
  await sequelize.transaction(async (transaction) => {
    await file.update({ deletedAt: new Date(), deletedByUserId: auth.user.id }, { transaction });
    await recordAudit(
      {
        ...auditContext(req),
        action: 'LEAVE_FILE_REMOVED',
        resourceType: 'leave_request',
        resourceId: request.id,
        oldValue: { file: file.originalName },
      },
      transaction,
    );
  });
  return getRequest(auth, id);
}
