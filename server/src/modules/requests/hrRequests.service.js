import { Op } from 'sequelize';
import { z } from 'zod';
import {
  sequelize,
  ApprovalStep,
  Employee,
  EmployeeEntityAssignment,
  Entity,
  HrRequest,
  HrRequestAction,
  HrRequestAttachment,
  LeaveRequest,
  LeaveType,
  RequestType,
  Shift,
  User,
} from '../../database/models/index.js';
import { auditContext, recordAudit } from '../../services/audit.service.js';
import { checkFile } from '../../services/attachments/fileTypes.js';
import { removeFile, saveFile } from '../../services/attachments/storage.js';
import { isRuleEnabled, notifyOnce, ruleTimings } from '../../services/notifications.service.js';
import { getEmployeeScope, isInScope } from '../../services/scope.service.js';
import { AppError } from '../../utils/AppError.js';
import { daysBetween, localDate } from '../../utils/workTime.js';
import { MANAGER_ROLES, getRoleCode } from '../employees/hierarchy.service.js';
import { permittedEntities } from '../hrms/hrms.service.js';
import * as leaveRequests from '../leave/leaveRequests.service.js';
import { activeDelegatorsFor } from './requestSetup.service.js';
import { applyRequest } from './requestApply.service.js';

/**
 * Stage 12B — the request centre (rows 122–125, 129, 135): one engine for every HR request. Each request moves
 * through the approval steps of its entity and type (12A; no steps = the reporting manager); a delegate may decide
 * for the person who delegated; nobody decides their own request. Every action is kept (row 129) and the employee
 * is told the outcome. Approved requests are applied in 12C. Leave keeps its own flow (decision 1) but is listed in
 * My requests and My approvals too.
 */

export const MAX_SHIFT_CHANGE_DAYS = 31;
const notFound = () => new AppError(404, 'NOT_FOUND', 'Request not found.');
const invalid = (field, message) =>
  new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', [{ field, message }]);
const wrongState = (message) => new AppError(409, 'WRONG_STATE', message);
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a 24-hour time like 09:05.');

/** The details each kind of request needs (row 122: dates, details, reason). */
const DETAILS = {
  REGULARIZATION: z
    .object({
      inTime: time.nullable().optional(),
      outTime: time.nullable().optional(),
      outNextDay: z.boolean().optional().default(false),
    })
    .strict()
    .refine((d) => d.inTime || d.outTime, { message: 'Give the IN or OUT time (or both).', path: ['inTime'] }),
  SHIFT_CHANGE: z.object({ shiftId: z.number({ message: 'Choose the shift.' }).int().positive() }).strict(),
  OVERTIME: z
    .object({
      minutes: z
        .number({ message: 'Give the extra minutes.' })
        .int()
        .min(15, 'At least 15 minutes.')
        .max(720, 'At most 720 minutes (12 hours).'),
    })
    .strict(),
  COMP_OFF: z
    .object({ days: z.union([z.literal(0.5), z.literal(1)], { message: 'Choose a half or a full day.' }) })
    .strict(),
  GENERAL: z.object({}).strict(),
};
const SINGLE_DAY = new Set(['REGULARIZATION', 'OVERTIME', 'COMP_OFF']);
const PAST_ONLY = new Set(['REGULARIZATION', 'OVERTIME', 'COMP_OFF']);

const todayIn = async (entityId) => {
  const entity = await Entity.findByPk(entityId, { attributes: ['timezone'] });
  return localDate(new Date(), entity?.timezone ?? 'UTC');
};

/* ---------------- Approvers ---------------- */

/** The approval steps in force for an entity and type; none set up = the reporting manager (decision 3). */
async function stepsFor(entityId, requestTypeId, transaction) {
  const steps = await ApprovalStep.findAll({
    where: { entityId, requestTypeId, status: 'ACTIVE' },
    order: [['stepOrder', 'ASC']],
    transaction,
  });
  return steps.length ? steps : [{ stepOrder: 1, approverKind: 'REPORTING_MANAGER' }];
}

async function managerChain(employeeId, transaction) {
  const chain = [];
  let current = await Employee.findByPk(employeeId, { attributes: ['id', 'managerEmployeeId'], transaction });
  for (let depth = 0; current?.managerEmployeeId && depth < 20; depth += 1) {
    const manager = await Employee.findByPk(current.managerEmployeeId, {
      attributes: ['id', 'managerEmployeeId', 'status'],
      transaction,
    });
    if (!manager) break;
    if (manager.status === 'ACTIVE') chain.push(Number(manager.id));
    current = manager;
  }
  return chain;
}

/**
 * Who may decide a step: `ids` (named people) and/or `admins` (anyone with the Admin role). When nobody fits —
 * no manager, an inactive named approver — the step goes to the Admins, so no request is ever stuck.
 */
async function approversOf(request, step, transaction) {
  const employee = await Employee.findByPk(request.employeeId, {
    attributes: ['id', 'managerEmployeeId'],
    transaction,
  });
  const activeIds = async (ids) => {
    if (!ids.length) return [];
    const rows = await Employee.findAll({ where: { id: ids, status: 'ACTIVE' }, attributes: ['id'], transaction });
    return rows.map((r) => Number(r.id));
  };
  let ids = [];
  if (step.approverKind === 'REPORTING_MANAGER') {
    ids = await activeIds(employee.managerEmployeeId ? [Number(employee.managerEmployeeId)] : []);
  } else if (step.approverKind === 'EMPLOYEE') {
    ids = await activeIds(step.approverEmployeeId ? [Number(step.approverEmployeeId)] : []);
  } else if (step.approverKind === 'ROLE' && step.approverRoleCode === 'ADMIN') {
    return { ids: [], admins: true };
  } else if (step.approverKind === 'ROLE') {
    const chain = await managerChain(request.employeeId, transaction);
    for (const id of chain) if (MANAGER_ROLES.includes(await getRoleCode(id, { transaction }))) ids.push(id);
  }
  ids = ids.filter((id) => id !== Number(request.employeeId));
  return ids.length ? { ids, admins: false } : { ids: [], admins: true };
}

const fits = (set, employeeId, roleCode) =>
  set.ids.includes(Number(employeeId)) || (set.admins && roleCode === 'ADMIN');

/** The current step of a request, as configured now (a shorter list = the request is on its last step). */
async function currentStep(request, transaction) {
  const steps = await stepsFor(request.entityId, request.requestTypeId, transaction);
  const index = Math.min(request.currentStep, steps.length) - 1;
  return { step: steps[index], stepNo: index + 1, total: steps.length };
}

/**
 * May this user decide the request now? Returns { onBehalfOf } (null = as themselves, or the delegator's id), or
 * null. Never their own request, also not through a delegation.
 */
async function decision(auth, request, transaction) {
  if (request.status !== 'PENDING' || !auth.permissions.has('hr_requests.approve')) return null;
  if (Number(request.employeeId) === Number(auth.employee.id)) return null;
  const { step } = await currentStep(request, transaction);
  const set = await approversOf(request, step, transaction);
  if (fits(set, auth.employee.id, auth.role.code)) return { onBehalfOf: null };
  for (const delegatorId of await activeDelegatorsFor(auth.employee.id, request.requestTypeId)) {
    if (delegatorId === Number(request.employeeId)) continue;
    if (fits(set, delegatorId, await getRoleCode(delegatorId, { transaction }))) return { onBehalfOf: delegatorId };
  }
  return null;
}

async function canSee(auth, request) {
  if (Number(request.employeeId) === Number(auth.employee.id)) return true;
  if (auth.permissions.has('hr_requests.view_all') && isInScope(await getEmployeeScope(auth), request.employeeId)) {
    return true;
  }
  if (await decision(auth, request)) return true;
  return Boolean(await HrRequestAction.findOne({ where: { requestId: request.id, actorUserId: auth.user.id } }));
}

/* ---------------- Notifications (rows 125, 129) ---------------- */

async function usersOf(employeeIds) {
  if (!employeeIds.length) return [];
  const users = await User.findAll({ where: { employeeId: employeeIds, status: 'ACTIVE' }, attributes: ['id'] });
  return users.map((u) => Number(u.id));
}
async function adminUserIds() {
  const rows = await sequelize.query(
    `SELECT u.id FROM users u JOIN user_roles ur ON ur.user_id = u.id JOIN roles r ON r.id = ur.role_id
      WHERE r.code = 'ADMIN' AND u.status = 'ACTIVE'`,
    { type: 'SELECT' },
  );
  return rows.map((r) => Number(r.id));
}

/** Tells the approvers of the current step (and their active delegates) that a request is waiting. */
async function notifyApprovers(request, type, employee, keySuffix = null) {
  const eventCode = keySuffix ? 'HR_REQUEST_REMINDER' : 'HR_REQUEST_WAITING';
  if (!(await isRuleEnabled(eventCode))) return;
  const { step, stepNo } = await currentStep(request);
  const set = await approversOf(request, step);
  const today = await todayIn(request.entityId);
  let userIds = await usersOf(set.ids);
  if (set.admins) userIds.push(...(await adminUserIds()));
  const delegates = await sequelize.query(
    `SELECT DISTINCT d.delegate_employee_id AS id FROM approval_delegations d
      WHERE d.revoked_at IS NULL AND d.from_date <= :today AND d.to_date >= :today
        AND (d.request_type_id IS NULL OR d.request_type_id = :typeId)
        AND d.delegator_employee_id IN (:ids)`,
    { replacements: { today, typeId: request.requestTypeId, ids: set.ids.length ? set.ids : [0] }, type: 'SELECT' },
  );
  userIds.push(
    ...(await usersOf(delegates.map((d) => Number(d.id)).filter((id) => id !== Number(request.employeeId)))),
  );
  const own = await usersOf([Number(request.employeeId)]);
  userIds = [...new Set(userIds)].filter((id) => !own.includes(id));
  for (const recipientUserId of userIds) {
    await notifyOnce({
      recipientUserId,
      eventCode,
      entityType: 'hr_request',
      entityId: request.id,
      title: `${keySuffix ? 'Reminder: ' : ''}${type.name} from ${employee.displayName} is waiting for you`,
      body: `${request.requestNo}: ${request.fromDate}${request.toDate !== request.fromDate ? ` to ${request.toDate}` : ''}.`,
      key: `hr_request:${request.id}:waiting:${stepNo}:${recipientUserId}${keySuffix ? `:${keySuffix}` : ''}`,
    });
  }
}

async function notifyEmployee(request, type, outcome, remark) {
  if (!(await isRuleEnabled('HR_REQUEST_DECIDED'))) return;
  for (const recipientUserId of await usersOf([Number(request.employeeId)])) {
    await notifyOnce({
      recipientUserId,
      eventCode: 'HR_REQUEST_DECIDED',
      entityType: 'hr_request',
      entityId: request.id,
      title: `Your ${type.name.toLowerCase()} request ${request.requestNo} was ${outcome}`,
      body: remark || null,
      key: `hr_request:${request.id}:${outcome}`,
    });
  }
}

/* ---------------- Presenting ---------------- */

const person = (e) => (e ? { id: Number(e.id), displayName: e.displayName, employeeCode: e.employeeCode } : null);
const userName = (as) => ({
  model: User,
  as,
  attributes: ['id'],
  include: [{ model: Employee, as: 'employee', attributes: ['id', 'displayName'] }],
});
const listInclude = () => [
  { model: Employee, as: 'employee', attributes: ['id', 'displayName', 'employeeCode', 'managerEmployeeId'] },
  { model: RequestType, as: 'requestType' },
  { model: Entity, as: 'entity', attributes: ['id', 'code', 'name'] },
];
const presentListItem = (r) => ({
  source: 'HR',
  id: Number(r.id),
  requestNo: r.requestNo,
  type: { id: Number(r.requestType.id), code: r.requestType.code, name: r.requestType.name, kind: r.requestType.kind },
  employee: person(r.employee),
  entity: { id: Number(r.entity.id), code: r.entity.code, name: r.entity.name },
  fromDate: r.fromDate,
  toDate: r.toDate,
  details: r.detailsJson ?? {},
  status: r.status,
  currentStep: r.currentStep,
  applied: Boolean(r.appliedAt),
  createdAt: r.createdAt,
});
const presentLeave = (r) => ({
  source: 'LEAVE',
  id: Number(r.id),
  requestNo: r.requestNo,
  type: { code: 'LEAVE', name: r.leaveType?.name ? `Leave · ${r.leaveType.name}` : 'Leave', kind: 'LEAVE' },
  employee: r.employee ?? null,
  entity: r.entity ?? null,
  fromDate: r.fromDate,
  toDate: r.toDate,
  details: { units: r.units },
  status: r.status,
  createdAt: r.createdAt,
});

/** One request with its history, files and what the viewer may do (row 129). */
export async function getRequest(auth, id) {
  const request = await HrRequest.findByPk(id, { include: listInclude() });
  if (!request || !(await canSee(auth, request))) throw notFound();
  const [actions, files, can, position] = await Promise.all([
    HrRequestAction.findAll({
      where: { requestId: request.id },
      include: [userName('actor'), { model: Employee, as: 'onBehalfOf', attributes: ['id', 'displayName'] }],
      order: [
        ['createdAt', 'ASC'],
        ['id', 'ASC'],
      ],
    }),
    HrRequestAttachment.findAll({
      where: { requestId: request.id, deletedAt: null },
      include: [userName('uploadedBy')],
      order: [['createdAt', 'ASC']],
    }),
    decision(auth, request),
    currentStep(request),
  ]);
  const own = Number(request.employeeId) === Number(auth.employee.id);
  const shift =
    request.requestType.kind === 'SHIFT_CHANGE' && request.detailsJson?.shiftId
      ? await Shift.findByPk(request.detailsJson.shiftId, { attributes: ['id', 'code', 'name'] })
      : null;
  return {
    ...presentListItem(request),
    reason: request.reason,
    shift: shift ? { id: Number(shift.id), code: shift.code, name: shift.name } : null,
    needsAttachment: request.requestType.needsAttachment,
    steps: { current: request.status === 'PENDING' ? position.stepNo : null, total: position.total },
    applyResult: request.applyResultJson ?? null,
    history: actions.map((a) => ({
      id: Number(a.id),
      action: a.action,
      stepOrder: a.stepOrder,
      actor: a.actor?.employee?.displayName ?? (a.actorUserId ? null : 'System'),
      onBehalfOf: a.onBehalfOf?.displayName ?? null,
      remark: a.remark,
      at: a.createdAt,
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
      decide: Boolean(can),
      onBehalfOf: can?.onBehalfOf
        ? (await Employee.findByPk(can.onBehalfOf, { attributes: ['displayName'] }))?.displayName
        : null,
      cancel: own && request.status === 'PENDING',
      attach: own && request.status === 'PENDING',
      apply: request.status === 'APPROVED' && !request.appliedAt && auth.permissions.has('request_setup.manage'),
    },
  };
}

/* ---------------- Submitting (rows 122–124) ---------------- */

export async function submitRequest(auth, body, req) {
  const type = await RequestType.findByPk(body.requestTypeId);
  if (!type || type.status !== 'ACTIVE') throw invalid('requestTypeId', 'Choose an available request type.');
  const toDate = SINGLE_DAY.has(type.kind) ? body.fromDate : (body.toDate ?? body.fromDate);
  if (toDate < body.fromDate) throw invalid('toDate', 'The end date cannot be before the start date.');
  const parsed = DETAILS[type.kind].safeParse(body.details ?? {});
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw invalid(`details.${issue.path.join('.') || 'details'}`, issue.message);
  }
  const details = parsed.data;

  const assignment = await EmployeeEntityAssignment.findOne({
    where: {
      employeeId: auth.employee.id,
      entityId: body.entityId,
      effectiveFrom: { [Op.lte]: body.fromDate },
      [Op.or]: [{ effectiveTo: null }, { effectiveTo: { [Op.gte]: body.fromDate } }],
    },
  });
  if (!assignment) throw invalid('entityId', 'You are not assigned to this entity on that date.');
  const today = await todayIn(body.entityId);
  if (PAST_ONLY.has(type.kind) && body.fromDate > today) {
    throw invalid('fromDate', 'This request is for a day that has already happened.');
  }
  if (type.kind === 'REGULARIZATION' && details.inTime && details.outTime && !details.outNextDay) {
    if (details.outTime <= details.inTime)
      throw invalid('details.outTime', 'OUT must be after IN (or tick "next day").');
  }
  if (type.kind === 'SHIFT_CHANGE') {
    const shift = await Shift.findByPk(details.shiftId);
    if (!shift || shift.status !== 'ACTIVE' || Number(shift.entityId) !== Number(body.entityId)) {
      throw invalid('details.shiftId', 'Choose an active shift of this entity.');
    }
    if (daysBetween(body.fromDate, toDate) + 1 > MAX_SHIFT_CHANGE_DAYS) {
      throw invalid('toDate', `A shift change covers at most ${MAX_SHIFT_CHANGE_DAYS} days.`);
    }
  }

  const id = await sequelize.transaction(async (transaction) => {
    const overlap = await HrRequest.findOne({
      where: {
        employeeId: auth.employee.id,
        requestTypeId: type.id,
        status: ['PENDING', 'APPROVED'],
        fromDate: { [Op.lte]: toDate },
        toDate: { [Op.gte]: body.fromDate },
      },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (overlap) throw invalid('fromDate', `You already have ${overlap.requestNo} for these dates.`);
    const created = await HrRequest.create(
      {
        requestNo: `TMP-${Date.now()}-${auth.employee.id}`.slice(0, 20),
        entityId: body.entityId,
        employeeId: auth.employee.id,
        requestTypeId: type.id,
        fromDate: body.fromDate,
        toDate,
        detailsJson: details,
        reason: body.reason,
        submittedByUserId: auth.user.id,
      },
      { transaction },
    );
    await created.update({ requestNo: `RQ-${String(created.id).padStart(6, '0')}` }, { transaction });
    await HrRequestAction.create(
      { requestId: created.id, action: 'SUBMITTED', actorUserId: auth.user.id, remark: null },
      { transaction },
    );
    await recordAudit(
      {
        ...auditContext(req),
        action: 'HR_REQUEST_SUBMITTED',
        resourceType: 'hr_request',
        resourceId: created.id,
        newValue: { requestNo: created.requestNo, type: type.code, fromDate: body.fromDate, toDate },
      },
      transaction,
    );
    return created.id;
  });
  const request = await HrRequest.findByPk(id);
  await notifyApprovers(request, type, auth.employee);
  return getRequest(auth, id);
}

/* ---------------- Deciding (rows 125, 129) ---------------- */

/** Approve or reject the current step. The last approval makes the request APPROVED (applied in 12C). */
export async function decideRequest(auth, id, { decision: choice, remark }, req) {
  let outcome;
  await sequelize.transaction(async (transaction) => {
    const request = await HrRequest.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!request || !(await canSee(auth, request))) throw notFound();
    if (request.status !== 'PENDING') throw wrongState('This request has already been decided.');
    const can = await decision(auth, request, transaction);
    if (!can) throw new AppError(403, 'FORBIDDEN', 'This request is not waiting for you.');
    if (choice === 'REJECT' && !remark) throw invalid('remark', 'Give the reason for rejecting.');
    const type = await RequestType.findByPk(request.requestTypeId, { transaction });
    if (choice === 'APPROVE' && type.needsAttachment) {
      const files = await HrRequestAttachment.count({ where: { requestId: request.id, deletedAt: null }, transaction });
      if (!files) throw wrongState('This request needs an attachment before it can be approved.');
    }
    const { stepNo, total } = await currentStep(request, transaction);
    await HrRequestAction.create(
      {
        requestId: request.id,
        stepOrder: stepNo,
        action: choice === 'APPROVE' ? 'APPROVED' : 'REJECTED',
        actorUserId: auth.user.id,
        onBehalfOfEmployeeId: can.onBehalfOf,
        remark: remark ?? null,
      },
      { transaction },
    );
    if (choice === 'REJECT') {
      await request.update({ status: 'REJECTED' }, { transaction });
      outcome = 'rejected';
    } else if (stepNo < total) {
      await request.update({ currentStep: stepNo + 1 }, { transaction });
      outcome = 'next';
    } else {
      await request.update({ status: 'APPROVED' }, { transaction });
      outcome = 'approved';
    }
    await recordAudit(
      {
        ...auditContext(req),
        action: choice === 'APPROVE' ? 'HR_REQUEST_APPROVED' : 'HR_REQUEST_REJECTED',
        resourceType: 'hr_request',
        resourceId: request.id,
        newValue: {
          requestNo: request.requestNo,
          step: stepNo,
          of: total,
          onBehalfOfEmployeeId: can.onBehalfOf,
          status: request.status,
        },
      },
      transaction,
    );
  });
  const request = await HrRequest.findByPk(id);
  const type = await RequestType.findByPk(request.requestTypeId);
  if (outcome === 'next') {
    await notifyApprovers(request, type, await Employee.findByPk(request.employeeId));
  } else {
    // 12C: the last approval applies the request (attendance, temporary shift, leave credit…).
    const applied = outcome === 'approved' ? await applyRequest(request.id, auth.user.id, req) : null;
    await notifyEmployee(request, type, outcome, [remark, applied?.message].filter(Boolean).join(' '));
  }
  return getRequest(auth, id);
}

/** An Admin applies an approved request again after fixing what stopped it (12C). */
export async function reapplyRequest(auth, id, req) {
  const request = await HrRequest.findByPk(id);
  if (!request || !(await canSee(auth, request))) throw notFound();
  const result = await applyRequest(request.id, auth.user.id, req);
  return { ...(await getRequest(auth, id)), applyMessage: result.message, appliedNow: result.applied };
}

/**
 * Bulk approve / reject (row 127): each request is decided on its own with the same checks as one by one, so a
 * request the user may not decide, or one already decided, is reported and the others go ahead.
 */
export async function bulkDecide(auth, { items, decision: choice, remark }, req) {
  const results = [];
  for (const item of items) {
    try {
      if (item.source === 'LEAVE') {
        await leaveRequests.decideRequest(auth, item.id, { decision: choice, remark }, req);
      } else {
        await decideRequest(auth, item.id, { decision: choice, remark }, req);
      }
      results.push({ ...item, ok: true, message: null });
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      results.push({ ...item, ok: false, message: error.details?.[0]?.message ?? error.message });
    }
  }
  return { done: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length, results };
}

/**
 * Daily reminder (row 128): approvers of requests that have waited a day or more at their step are notified again,
 * at most once a day per request.
 */
export async function remindPending({ now = new Date() } = {}) {
  // Row 188: the reminder rule decides whether and how often (its interval; default one day).
  const rule = await ruleTimings('HR_REQUEST_REMINDER');
  if (!rule.enabled) return { reminded: 0 };
  const intervalMs = (rule.escalationMinutes ?? 1440) * 60000;
  const cutoff = new Date(now.getTime() - intervalMs);
  const day = `p${Math.floor(now.getTime() / intervalMs)}`;
  const waiting = await HrRequest.findAll({
    where: { status: 'PENDING', updatedAt: { [Op.lte]: cutoff } },
    // No reminders about inactive people (2026-12-02).
    include: [{ model: Employee, as: 'employee', attributes: [], where: { status: 'ACTIVE' } }],
    limit: 2000,
  });
  let reminded = 0;
  for (const request of waiting) {
    const type = await RequestType.findByPk(request.requestTypeId);
    const employee = await Employee.findByPk(request.employeeId);
    await notifyApprovers(request, type, employee, `reminder:${day}`);
    reminded += 1;
  }
  return { reminded };
}

/** The person withdraws their own request while it is pending. */
export async function cancelRequest(auth, id, { reason }, req) {
  await sequelize.transaction(async (transaction) => {
    const request = await HrRequest.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!request || Number(request.employeeId) !== Number(auth.employee.id)) throw notFound();
    if (request.status !== 'PENDING') throw wrongState('Only a pending request can be cancelled.');
    await request.update({ status: 'CANCELLED' }, { transaction });
    await HrRequestAction.create(
      { requestId: request.id, action: 'CANCELLED', actorUserId: auth.user.id, remark: reason },
      { transaction },
    );
    await recordAudit(
      {
        ...auditContext(req),
        action: 'HR_REQUEST_CANCELLED',
        resourceType: 'hr_request',
        resourceId: request.id,
        newValue: { requestNo: request.requestNo, reason },
      },
      transaction,
    );
  });
  return getRequest(auth, id);
}

/* ---------------- Lists (rows 122, 125, 135) ---------------- */

/** My requests: the new requests and my leave requests of the last 400 days, newest first. */
export async function listMine(auth, { status } = {}) {
  const since = localDate(new Date(Date.now() - 400 * 86400000), 'Asia/Kolkata');
  const where = { employeeId: auth.employee.id, toDate: { [Op.gte]: since }, ...(status ? { status } : {}) };
  const [hr, leave] = await Promise.all([
    HrRequest.findAll({ where, include: listInclude(), order: [['createdAt', 'DESC']], limit: 500 }),
    LeaveRequest.findAll({
      where,
      include: [
        { model: LeaveType, as: 'leaveType', attributes: ['id', 'name'] },
        { model: Entity, as: 'entity', attributes: ['id', 'code', 'name'] },
      ],
      order: [['createdAt', 'DESC']],
      limit: 500,
    }),
  ]);
  const items = [
    ...hr.map(presentListItem),
    ...leave.map((r) =>
      presentLeave({
        ...r.get(),
        entity: r.entity && { id: Number(r.entity.id), code: r.entity.code, name: r.entity.name },
      }),
    ),
  ];
  return items.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

/** My approvals: every pending request I may decide now, leave included (row 125), oldest first. */
export async function listApprovals(auth, { entityId, kind } = {}) {
  const items = [];
  if (auth.permissions.has('hr_requests.approve')) {
    const scopeEntities = (await permittedEntities(auth)).map((e) => Number(e.id));
    const pending = await HrRequest.findAll({
      where: {
        status: 'PENDING',
        employeeId: { [Op.ne]: auth.employee.id },
        '$employee.status$': 'ACTIVE', // inactive people are not shown (2026-12-02)
        ...(entityId ? { entityId } : {}),
      },
      include: listInclude(),
      order: [['createdAt', 'ASC']],
      limit: 1000,
    });
    for (const r of pending) {
      if (kind && r.requestType.kind !== kind) continue;
      const can = await decision(auth, r);
      // Admins may decide anywhere; others only see entities they may open, except as a delegate.
      if (can && (can.onBehalfOf || auth.role.dataScope === 'ALL' || scopeEntities.includes(Number(r.entityId)))) {
        items.push({ ...presentListItem(r), onBehalfOf: can.onBehalfOf });
      }
    }
  }
  if (
    (!kind || kind === 'LEAVE') &&
    ['leave_requests.approve', 'leave_requests.approve_all'].some((p) => auth.permissions.has(p))
  ) {
    for (const entity of await permittedEntities(auth)) {
      if (entityId && Number(entity.id) !== Number(entityId)) continue;
      const leave = await leaveRequests.listApprovals(auth, { entityId: entity.id });
      for (const l of leave) {
        items.push({
          source: 'LEAVE',
          id: l.id,
          requestNo: l.requestNo,
          type: { code: 'LEAVE', name: `Leave · ${l.leaveType?.name ?? ''}`.trim(), kind: 'LEAVE' },
          employee: l.employee,
          entity: { id: Number(entity.id), code: entity.code, name: entity.name },
          fromDate: l.fromDate,
          toDate: l.toDate,
          details: { units: l.units },
          status: l.status,
          createdAt: l.createdAt,
        });
      }
    }
  }
  return items.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
}

/** HR: the requests of people in scope (`hr_requests.view_all`), filtered. */
export async function listAll(auth, { status, entityId, requestTypeId, from, to }) {
  const scope = await getEmployeeScope(auth);
  const rows = await HrRequest.findAll({
    where: {
      ...(status ? { status } : {}),
      ...(entityId ? { entityId } : {}),
      ...(requestTypeId ? { requestTypeId } : {}),
      ...(from ? { toDate: { [Op.gte]: from } } : {}),
      ...(to ? { fromDate: { [Op.lte]: to } } : {}),
      ...(scope.all ? {} : { employeeId: scope.employeeIds }),
    },
    include: listInclude(),
    order: [['createdAt', 'DESC']],
    limit: 1000,
  });
  return rows.map(presentListItem);
}

/* ---------------- Attachments ---------------- */

export async function addAttachment(auth, id, upload, req) {
  const request = await HrRequest.findByPk(id);
  if (!request || Number(request.employeeId) !== Number(auth.employee.id)) throw notFound();
  if (request.status !== 'PENDING') throw wrongState('Files can be added while the request is pending.');
  const { mimeType, name } = await checkFile(upload.buffer, upload.originalname);
  const stored = await saveFile(upload.buffer);
  try {
    await sequelize.transaction(async (transaction) => {
      await HrRequestAttachment.create(
        {
          requestId: request.id,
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
          action: 'HR_REQUEST_FILE_ADDED',
          resourceType: 'hr_request',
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

export async function findAttachment(auth, id, fileId) {
  const request = await HrRequest.findByPk(id);
  if (!request || !(await canSee(auth, request))) throw notFound();
  const file = await HrRequestAttachment.findOne({ where: { id: fileId, requestId: request.id, deletedAt: null } });
  if (!file) throw new AppError(404, 'NOT_FOUND', 'File not found.');
  return file;
}

export async function removeAttachment(auth, id, fileId, req) {
  const file = await findAttachment(auth, id, fileId);
  const request = await HrRequest.findByPk(id);
  if (Number(file.uploadedByUserId) !== Number(auth.user.id) || request.status !== 'PENDING') {
    throw wrongState('Only your own file, while the request is pending, can be removed.');
  }
  await sequelize.transaction(async (transaction) => {
    await file.update({ deletedAt: new Date(), deletedByUserId: auth.user.id }, { transaction });
    await recordAudit(
      {
        ...auditContext(req),
        action: 'HR_REQUEST_FILE_REMOVED',
        resourceType: 'hr_request',
        resourceId: request.id,
        oldValue: { file: file.originalName },
      },
      transaction,
    );
  });
  return getRequest(auth, id);
}

/** What the "New request" form needs: the active request types and the active shifts of the entity. */
export async function formOptions(auth, { entityId }) {
  const assigned = await EmployeeEntityAssignment.count({ where: { employeeId: auth.employee.id, entityId } });
  if (!assigned) throw invalid('entityId', 'You are not assigned to this entity.');
  const [types, shifts] = await Promise.all([
    RequestType.findAll({ where: { status: 'ACTIVE' }, order: [['name', 'ASC']] }),
    Shift.findAll({ where: { entityId, status: 'ACTIVE' }, order: [['name', 'ASC']] }),
  ]);
  return {
    types: types.map((t) => ({
      id: Number(t.id),
      code: t.code,
      name: t.name,
      kind: t.kind,
      needsAttachment: t.needsAttachment,
    })),
    shifts: shifts.map((s) => ({
      id: Number(s.id),
      code: s.code,
      name: s.name,
      startTime: String(s.startTime).slice(0, 5),
      endTime: String(s.endTime).slice(0, 5),
    })),
  };
}
