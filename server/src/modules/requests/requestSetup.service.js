import { Op, QueryTypes } from 'sequelize';
import { sequelize, ApprovalDelegation, ApprovalStep, Employee, RequestType } from '../../database/models/index.js';
import { auditContext, recordAudit } from '../../services/audit.service.js';
import { AppError } from '../../utils/AppError.js';
import { localDate } from '../../utils/workTime.js';
import { MANAGER_ROLES, getRoleCode } from '../employees/hierarchy.service.js';
import { requireEntityAccess } from '../hrms/hrms.service.js';

/**
 * Stage 12A — request setup: request types (row 21), approval steps per entity and request type (row 126) and
 * delegation of approvals (row 128). Without steps, the reporting manager approves (decision 3).
 */

export const MAX_STEPS = 5;
const invalid = (field, message) =>
  new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', [{ field, message }]);
const notFound = (what) => new AppError(404, 'NOT_FOUND', `${what} not found.`);
const today = () => localDate(new Date(), 'Asia/Kolkata');
const person = (e) => (e ? { id: Number(e.id), displayName: e.displayName, employeeCode: e.employeeCode } : null);
const audit = (req, action, resourceType, resourceId, oldValue, newValue, transaction) =>
  recordAudit({ ...auditContext(req), action, resourceType, resourceId, oldValue, newValue }, transaction);

/* ---------------- Request types (row 21) ---------------- */

const presentType = (t) => ({
  id: Number(t.id),
  code: t.code,
  name: t.name,
  kind: t.kind,
  needsAttachment: t.needsAttachment,
  isSystem: t.isSystem,
  status: t.status,
});

export async function listTypes({ status } = {}) {
  const rows = await RequestType.findAll({ where: status ? { status } : {}, order: [['name', 'ASC']] });
  return rows.map(presentType);
}

/** New types are general requests (approved and recorded; nothing is applied automatically). */
export async function createType(body, req) {
  const row = await sequelize.transaction(async (transaction) => {
    if (await RequestType.findOne({ where: { code: body.code }, transaction })) {
      throw invalid('code', 'Another request type already uses this code.');
    }
    const created = await RequestType.create({ ...body, kind: 'GENERAL', isSystem: false }, { transaction });
    await audit(req, 'REQUEST_TYPE_CREATED', 'request_type', created.id, null, presentType(created), transaction);
    return created;
  });
  return presentType(row);
}

/** Built-in types keep their code and kind; any type can be renamed or switched off. */
export async function updateType(id, changes, req) {
  const row = await sequelize.transaction(async (transaction) => {
    const type = await RequestType.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!type) throw notFound('Request type');
    if (changes.code && changes.code !== type.code) {
      if (type.isSystem) throw invalid('code', 'The code of a built-in request type cannot change.');
      if (await RequestType.findOne({ where: { code: changes.code, id: { [Op.ne]: type.id } }, transaction })) {
        throw invalid('code', 'Another request type already uses this code.');
      }
    }
    const before = presentType(type);
    await type.update(changes, { transaction });
    await audit(req, 'REQUEST_TYPE_UPDATED', 'request_type', type.id, before, presentType(type), transaction);
    return type;
  });
  return presentType(row);
}

/* ---------------- Approval steps (row 126) ---------------- */

const presentStep = (s) => ({
  stepOrder: s.stepOrder,
  approverKind: s.approverKind,
  approverRoleCode: s.approverRoleCode,
  approverEmployee: person(s.approverEmployee),
});

export async function getSteps(auth, { entityId, requestTypeId }) {
  const entity = await requireEntityAccess(auth, entityId);
  const type = await RequestType.findByPk(requestTypeId);
  if (!type) throw notFound('Request type');
  const steps = await ApprovalStep.findAll({
    where: { entityId: entity.id, requestTypeId: type.id, status: 'ACTIVE' },
    include: [{ model: Employee, as: 'approverEmployee', attributes: ['id', 'displayName', 'employeeCode'] }],
    order: [['stepOrder', 'ASC']],
  });
  return {
    entity: { id: Number(entity.id), code: entity.code, name: entity.name },
    requestType: presentType(type),
    usesDefault: steps.length === 0,
    steps: steps.map(presentStep),
  };
}

/** A named approver must be active and able to approve (Manager or Admin role). */
async function checkApprover(employeeId, field, transaction) {
  const e = await Employee.findByPk(employeeId, { transaction });
  if (!e || e.status !== 'ACTIVE') throw invalid(field, 'Choose an active person.');
  if (!MANAGER_ROLES.includes(await getRoleCode(e.id, { transaction }))) {
    throw invalid(field, 'Only people with the Manager or Admin role can approve.');
  }
  return e;
}

/**
 * Replaces the steps of an entity and request type (row 126). An empty list = the default (reporting manager).
 * Requests already submitted keep the step they are on; the new steps apply from their next step.
 */
export async function saveSteps(auth, { entityId, requestTypeId, steps }, req) {
  const entity = await requireEntityAccess(auth, entityId);
  const type = await RequestType.findByPk(requestTypeId);
  if (!type) throw notFound('Request type');
  if (steps.length > MAX_STEPS) throw invalid('steps', `Use at most ${MAX_STEPS} steps.`);
  await sequelize.transaction(async (transaction) => {
    for (const [i, s] of steps.entries()) {
      const field = `steps.${i}`;
      if (s.approverKind === 'ROLE' && !MANAGER_ROLES.includes(s.approverRoleCode)) {
        throw invalid(`${field}.approverRoleCode`, 'Choose the Manager or Admin role.');
      }
      if (s.approverKind === 'EMPLOYEE') {
        if (!s.approverEmployeeId) throw invalid(`${field}.approverEmployeeId`, 'Choose the approver.');
        await checkApprover(s.approverEmployeeId, `${field}.approverEmployeeId`, transaction);
      }
    }
    const before = await ApprovalStep.findAll({ where: { entityId: entity.id, requestTypeId: type.id }, transaction });
    await ApprovalStep.destroy({ where: { entityId: entity.id, requestTypeId: type.id }, transaction });
    const values = steps.map((s, i) => ({
      entityId: entity.id,
      requestTypeId: type.id,
      stepOrder: i + 1,
      approverKind: s.approverKind,
      approverRoleCode: s.approverKind === 'ROLE' ? s.approverRoleCode : null,
      approverEmployeeId: s.approverKind === 'EMPLOYEE' ? s.approverEmployeeId : null,
    }));
    await ApprovalStep.bulkCreate(values, { transaction });
    const summary = (list) =>
      list.map((s) => [s.approverKind, s.approverRoleCode ?? s.approverEmployeeId ?? null].filter(Boolean).join(':'));
    await audit(
      req,
      'APPROVAL_STEPS_SAVED',
      'entity',
      entity.id,
      { requestType: type.code, steps: summary(before) },
      { requestType: type.code, steps: summary(values) },
      transaction,
    );
  });
  return getSteps(auth, { entityId, requestTypeId });
}

/* ---------------- Delegation (row 128) ---------------- */

const presentDelegation = (d, on = today()) => ({
  id: Number(d.id),
  delegator: person(d.delegator),
  delegate: person(d.delegate),
  fromDate: d.fromDate,
  toDate: d.toDate,
  requestType: d.requestType ? { id: Number(d.requestType.id), name: d.requestType.name } : null,
  reason: d.reason,
  revokedAt: d.revokedAt,
  state: d.revokedAt ? 'REVOKED' : d.toDate < on ? 'ENDED' : d.fromDate > on ? 'UPCOMING' : 'ACTIVE',
});
const delegationInclude = () => [
  { model: Employee, as: 'delegator', attributes: ['id', 'displayName', 'employeeCode'] },
  { model: Employee, as: 'delegate', attributes: ['id', 'displayName', 'employeeCode'] },
  { model: RequestType, as: 'requestType', attributes: ['id', 'name'] },
];
const managesAll = (auth) => auth.permissions.has('request_setup.manage');

export async function listDelegations(auth) {
  const mine = Number(auth.employee.id);
  const rows = await ApprovalDelegation.findAll({
    where: managesAll(auth) ? {} : { [Op.or]: [{ delegatorEmployeeId: mine }, { delegateEmployeeId: mine }] },
    include: delegationInclude(),
    order: [
      ['fromDate', 'DESC'],
      ['id', 'DESC'],
    ],
    limit: 500,
  });
  return rows.map((d) => presentDelegation(d));
}

/** The delegate decides what the delegator could decide, from-to (both included); never their own requests. */
export async function createDelegation(auth, body, req) {
  const delegatorId = Number(body.delegatorEmployeeId ?? auth.employee.id);
  if (delegatorId !== Number(auth.employee.id) && !managesAll(auth)) {
    throw new AppError(403, 'FORBIDDEN', 'You can only delegate your own approvals.');
  }
  if (body.toDate < body.fromDate) throw invalid('toDate', 'The end date cannot be before the start date.');
  if (body.toDate < today()) throw invalid('toDate', 'The end date has already passed.');
  if (Number(body.delegateEmployeeId) === delegatorId) {
    throw invalid('delegateEmployeeId', 'Choose someone else to decide for you.');
  }
  const row = await sequelize.transaction(async (transaction) => {
    await checkApprover(delegatorId, 'delegatorEmployeeId', transaction);
    await checkApprover(body.delegateEmployeeId, 'delegateEmployeeId', transaction);
    if (body.requestTypeId && !(await RequestType.findByPk(body.requestTypeId, { transaction }))) {
      throw invalid('requestTypeId', 'Choose a request type.');
    }
    const created = await ApprovalDelegation.create(
      {
        delegatorEmployeeId: delegatorId,
        delegateEmployeeId: body.delegateEmployeeId,
        fromDate: body.fromDate,
        toDate: body.toDate,
        requestTypeId: body.requestTypeId ?? null,
        reason: body.reason,
        createdByUserId: auth.user.id,
      },
      { transaction },
    );
    await audit(
      req,
      'APPROVAL_DELEGATED',
      'employee',
      delegatorId,
      null,
      {
        delegationId: Number(created.id),
        delegateEmployeeId: Number(body.delegateEmployeeId),
        fromDate: body.fromDate,
        toDate: body.toDate,
        requestTypeId: body.requestTypeId ?? null,
      },
      transaction,
    );
    return created;
  });
  return presentDelegation(await ApprovalDelegation.findByPk(row.id, { include: delegationInclude() }));
}

export async function revokeDelegation(auth, id, req) {
  await sequelize.transaction(async (transaction) => {
    const d = await ApprovalDelegation.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!d || (Number(d.delegatorEmployeeId) !== Number(auth.employee.id) && !managesAll(auth))) {
      throw notFound('Delegation');
    }
    if (d.revokedAt) throw new AppError(409, 'WRONG_STATE', 'This delegation has already been revoked.');
    if (d.toDate < today()) throw new AppError(409, 'WRONG_STATE', 'This delegation has already ended.');
    await d.update({ revokedAt: new Date() }, { transaction });
    await audit(
      req,
      'APPROVAL_DELEGATION_REVOKED',
      'employee',
      d.delegatorEmployeeId,
      null,
      { delegationId: Number(d.id) },
      transaction,
    );
  });
  return presentDelegation(await ApprovalDelegation.findByPk(id, { include: delegationInclude() }));
}

/**
 * The people a user may currently decide for through delegation (used by the approval engine in 12B): delegators
 * of active, unrevoked delegations to this person, for the given request type (or all types).
 */
export async function activeDelegatorsFor(employeeId, requestTypeId, on = today()) {
  const rows = await ApprovalDelegation.findAll({
    where: {
      delegateEmployeeId: employeeId,
      revokedAt: null,
      fromDate: { [Op.lte]: on },
      toDate: { [Op.gte]: on },
      [Op.or]: [{ requestTypeId: null }, ...(requestTypeId ? [{ requestTypeId }] : [])],
    },
  });
  return [...new Set(rows.map((r) => Number(r.delegatorEmployeeId)))];
}

/** The people who can approve (active Managers and Admins): the choice of delegate and named approver. */
export async function approverCandidates() {
  const rows = await sequelize.query(
    `SELECT DISTINCT e.id, e.display_name AS displayName, e.employee_code AS employeeCode, r.code AS roleCode
       FROM employees e
       JOIN users u ON u.employee_id = e.id
       JOIN user_roles ur ON ur.user_id = u.id
       JOIN roles r ON r.id = ur.role_id
      WHERE e.status = 'ACTIVE' AND r.code IN (:roles)
      ORDER BY e.display_name`,
    { replacements: { roles: MANAGER_ROLES }, type: QueryTypes.SELECT },
  );
  return rows.map((r) => ({ ...r, id: Number(r.id) }));
}
