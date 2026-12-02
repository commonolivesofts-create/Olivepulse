import { HRMS_ALWAYS_ON_ROLES, HRMS_STAFF_ROLES } from '../../database/accessCatalog.js';
import {
  sequelize,
  Employee,
  User,
  Role,
  Entity,
  EmployeeEntityAssignment,
  EmployeeModuleAccess,
} from '../../database/models/index.js';
import { recordAudit, auditContext } from '../../services/audit.service.js';
import { getEmployeeScope, isInScope, isSchoolOnly } from '../../services/scope.service.js';
import { AppError } from '../../utils/AppError.js';
import { localDate } from '../../utils/workTime.js';
import { activeOn, findEntity, presentEntity } from './entities.service.js';

/**
 * Stage 7A: HRMS context (entity selector), HRMS home, per-employee module access and entity assignments
 * (spreadsheet rows 1–5, 29). Group-wide view = anyone with entities.view (Admins by default).
 */

const GROUP_TIME_ZONE = 'Asia/Kolkata';
const today = () => localDate(new Date(), GROUP_TIME_ZONE);
const notFound = () => new AppError(404, 'NOT_FOUND', 'Employee not found.');

const presentAssignment = (row, date = today()) => ({
  id: Number(row.id),
  entity: row.entity ? { id: Number(row.entity.id), code: row.entity.code, name: row.entity.name } : null,
  isPrimary: row.isPrimary,
  effectiveFrom: row.effectiveFrom,
  effectiveTo: row.effectiveTo,
  current: row.effectiveFrom <= date && (row.effectiveTo === null || row.effectiveTo >= date),
});

const seesAllEntities = (auth) => auth.permissions.has('entities.view');

/** Entities the user may switch to in HRMS: all active ones for group viewers, otherwise their own assignments. */
export async function permittedEntities(auth) {
  if (seesAllEntities(auth)) {
    return Entity.findAll({ where: { status: 'ACTIVE' }, order: [['name', 'ASC']] });
  }
  const rows = await EmployeeEntityAssignment.findAll({
    where: { employeeId: auth.employee.id, ...activeOn(today()) },
    include: [{ model: Entity, as: 'entity', where: { status: 'ACTIVE' } }],
    order: [
      ['isPrimary', 'DESC'],
      ['effectiveFrom', 'ASC'],
    ],
  });
  const seen = new Map();
  for (const row of rows) if (!seen.has(row.entity.id)) seen.set(row.entity.id, row.entity);
  return [...seen.values()];
}

/** Checks that the user may work in the entity; out of scope = not found (roles-and-access.md). */
export async function requireEntityAccess(auth, entityId) {
  const entities = await permittedEntities(auth);
  const entity = entities.find((e) => Number(e.id) === Number(entityId));
  if (!entity) throw new AppError(404, 'NOT_FOUND', 'Entity not found.');
  return entity;
}

export async function getContext(auth) {
  const entities = await permittedEntities(auth);
  const primary = await EmployeeEntityAssignment.findOne({
    where: { employeeId: auth.employee.id, isPrimary: true, ...activeOn(today()) },
  });
  const primaryId = primary ? Number(primary.entityId) : null;
  const defaultEntity = entities.find((e) => Number(e.id) === primaryId) ?? entities[0] ?? null;
  return {
    entities: entities.map((e) => ({ id: Number(e.id), code: e.code, name: e.name, timezone: e.timezone })),
    defaultEntityId: defaultEntity ? Number(defaultEntity.id) : null,
    groupView: seesAllEntities(auth),
  };
}

/** HRMS home for the chosen entity. Only real figures; attendance figures arrive with Stage 7D. */
export async function getHome(auth, entityId) {
  const entity = await requireEntityAccess(auth, entityId);
  const date = localDate(new Date(), entity.timezone);
  const mine = await EmployeeEntityAssignment.findAll({
    where: { employeeId: auth.employee.id, entityId: entity.id },
    include: [{ model: Entity, as: 'entity' }],
    order: [['effectiveFrom', 'DESC']],
  });
  const home = {
    entity: presentEntity(entity),
    date,
    myAssignments: mine.map((row) => presentAssignment(row, date)),
    summary: null,
  };

  if (seesAllEntities(auth)) {
    const assignedIds = (
      await EmployeeEntityAssignment.findAll({
        attributes: ['employeeId'],
        where: { entityId: entity.id, ...activeOn(date) },
        include: [{ model: Employee, as: 'employee', attributes: [], where: { status: 'ACTIVE' } }],
      })
    ).map((row) => Number(row.employeeId));
    const uniqueAssigned = [...new Set(assignedIds)];
    const withHrms =
      uniqueAssigned.length === 0
        ? 0
        : await EmployeeModuleAccess.count({ where: { employeeId: uniqueAssigned, hrmsEnabled: true } });
    // Active employees with no entity at all today: they cannot be part of HRMS until assigned.
    const [[{ unassigned }]] = await sequelize.query(
      `SELECT COUNT(*) AS unassigned FROM employees e
       WHERE e.status = 'ACTIVE' AND NOT EXISTS (
         SELECT 1 FROM employee_entity_assignments a
         WHERE a.employee_id = e.id AND a.effective_from <= :date AND (a.effective_to IS NULL OR a.effective_to >= :date))`,
      { replacements: { date } },
    );
    home.summary = {
      assignedEmployees: uniqueAssigned.length,
      withHrmsAccess: withHrms,
      unassignedEmployees: Number(unassigned),
    };
  }
  return home;
}

async function loadEmployeeInScope(auth, employeeId, transaction) {
  const scope = await getEmployeeScope(auth);
  if (!isInScope(scope, employeeId)) throw notFound();
  const employee = await Employee.findByPk(employeeId, {
    include: [{ model: User, as: 'user', include: [{ model: Role, as: 'roles', through: { attributes: [] } }] }],
    transaction,
    lock: transaction ? transaction.LOCK.UPDATE : undefined,
  });
  if (!employee) throw notFound();
  return employee;
}

const roleOf = (employee) => employee.user?.roles?.[0]?.code ?? null;

export async function getEmployeeHrms(auth, employeeId) {
  const employee = await loadEmployeeInScope(auth, employeeId);
  const access = await EmployeeModuleAccess.findByPk(employee.id);
  const role = roleOf(employee);
  const isAdmin = role === 'ADMIN';
  const staff = HRMS_STAFF_ROLES.includes(role);
  const assignments = await EmployeeEntityAssignment.findAll({
    where: { employeeId: employee.id },
    include: [{ model: Entity, as: 'entity' }],
    order: [
      ['effectiveFrom', 'DESC'],
      ['id', 'DESC'],
    ],
  });
  // Product owner 2026-12-02: people who work only for a school never have Tasks (session.service.js).
  const schoolOnly = !isAdmin && !staff && (await isSchoolOnly(employee.id));
  return {
    employeeId: Number(employee.id),
    modules: {
      tasks: isAdmin || (!staff && !schoolOnly && (access ? access.tasksEnabled : true)),
      hrms: isAdmin || staff || schoolOnly || (access ? access.hrmsEnabled : false),
      // Admins always have both; HR and Payroll Admins always HRMS only (session.service.js loadModuleAccess).
      fixed: isAdmin || staff || schoolOnly,
      schoolOnly,
      effectiveFrom: access?.effectiveFrom ?? null,
    },
    assignments: assignments.map((row) => presentAssignment(row)),
  };
}

export async function setModuleAccess(auth, employeeId, { tasksEnabled, hrmsEnabled }, req) {
  if (!tasksEnabled && !hrmsEnabled) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Keep at least one module on.', [
      { field: 'hrmsEnabled', message: 'Choose Tasks, HRMS or both.' },
    ]);
  }
  await sequelize.transaction(async (transaction) => {
    const employee = await loadEmployeeInScope(auth, employeeId, transaction);
    if (HRMS_ALWAYS_ON_ROLES.includes(roleOf(employee))) {
      throw new AppError(
        409,
        'ADMIN_MODULES_FIXED',
        roleOf(employee) === 'ADMIN'
          ? 'Admins always have both Tasks and HRMS.'
          : 'HR and Payroll Admins always have HRMS only.',
      );
    }
    const existing = await EmployeeModuleAccess.findByPk(employee.id, { transaction, lock: transaction.LOCK.UPDATE });
    const before = existing
      ? { tasksEnabled: existing.tasksEnabled, hrmsEnabled: existing.hrmsEnabled }
      : { tasksEnabled: true, hrmsEnabled: false };
    if (before.tasksEnabled === tasksEnabled && before.hrmsEnabled === hrmsEnabled) return;
    const values = { tasksEnabled, hrmsEnabled, effectiveFrom: today(), updatedByUserId: auth.user.id };
    if (existing) await existing.update(values, { transaction });
    else await EmployeeModuleAccess.create({ employeeId: employee.id, ...values }, { transaction });
    await recordAudit(
      {
        ...auditContext(req),
        action: 'MODULE_ACCESS_CHANGED',
        resourceType: 'employee',
        resourceId: employee.id,
        oldValue: before,
        newValue: { tasksEnabled, hrmsEnabled },
      },
      transaction,
    );
    // Product owner 2026-11-25: without Tasks there are no daily updates, so the person is exempted from daily
    // reports automatically (the existing DAY-002 setting, audited the same way). Turning Tasks back on does not
    // undo it: the Admin chooses the requirement again on the employee's page.
    if (!tasksEnabled && employee.dailyRequirementOverride !== 'EXEMPT') {
      await Employee.update({ dailyRequirementOverride: 'EXEMPT' }, { where: { id: employee.id }, transaction });
      await recordAudit(
        {
          ...auditContext(req),
          action: 'REPORT_POLICY_CHANGED',
          resourceType: 'employee',
          resourceId: employee.id,
          oldValue: { dailyRequirementOverride: employee.dailyRequirementOverride },
          newValue: { dailyRequirementOverride: 'EXEMPT' },
          reason: 'Tasks module turned off',
        },
        transaction,
      );
    }
  });
  return getEmployeeHrms(auth, employeeId);
}

const overlaps = (a, from, to) => a.effectiveFrom <= (to ?? '9999-12-31') && from <= (a.effectiveTo ?? '9999-12-31');

/** Spreadsheet row 29: dated assignments, one primary entity at a time, no overlapping stay in one entity. */
export async function addAssignment(auth, employeeId, { entityId, isPrimary, effectiveFrom, effectiveTo }, req) {
  if (effectiveTo && effectiveTo < effectiveFrom) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', [
      { field: 'effectiveTo', message: 'The end date cannot be before the start date.' },
    ]);
  }
  await sequelize.transaction(async (transaction) => {
    // Locking the employee row serialises assignment changes for this employee (no partial unique index on MariaDB).
    const employee = await loadEmployeeInScope(auth, employeeId, transaction);
    const entity = await findEntity(entityId, { transaction });
    if (entity.status !== 'ACTIVE') {
      throw new AppError(409, 'ENTITY_INACTIVE', 'This entity is inactive.', [
        { field: 'entityId', message: 'Choose an active entity.' },
      ]);
    }
    const existing = await EmployeeEntityAssignment.findAll({ where: { employeeId: employee.id }, transaction });
    if (existing.some((a) => Number(a.entityId) === Number(entityId) && overlaps(a, effectiveFrom, effectiveTo))) {
      throw new AppError(409, 'ASSIGNMENT_OVERLAP', 'The employee is already assigned to this entity in that period.', [
        { field: 'effectiveFrom', message: 'Overlaps an existing assignment to this entity.' },
      ]);
    }
    if (isPrimary && existing.some((a) => a.isPrimary && overlaps(a, effectiveFrom, effectiveTo))) {
      throw new AppError(
        409,
        'PRIMARY_OVERLAP',
        'The employee already has a primary entity in that period. End it first, or add this one as additional.',
        [{ field: 'isPrimary', message: 'Only one primary entity at a time.' }],
      );
    }
    const created = await EmployeeEntityAssignment.create(
      { employeeId: employee.id, entityId, isPrimary, effectiveFrom, effectiveTo, createdByUserId: auth.user.id },
      { transaction },
    );
    await recordAudit(
      {
        ...auditContext(req),
        action: 'ENTITY_ASSIGNMENT_ADDED',
        resourceType: 'employee',
        resourceId: employee.id,
        newValue: { assignmentId: Number(created.id), entity: entity.code, isPrimary, effectiveFrom, effectiveTo },
      },
      transaction,
    );
  });
  return getEmployeeHrms(auth, employeeId);
}

/** Ends an assignment on a date (history is kept, never deleted). */
export async function endAssignment(auth, assignmentId, { effectiveTo }, req) {
  let employeeId;
  await sequelize.transaction(async (transaction) => {
    const assignment = await EmployeeEntityAssignment.findByPk(assignmentId, {
      include: [{ model: Entity, as: 'entity' }],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!assignment) throw new AppError(404, 'NOT_FOUND', 'Assignment not found.');
    employeeId = Number(assignment.employeeId);
    await loadEmployeeInScope(auth, employeeId, transaction);
    if (effectiveTo < assignment.effectiveFrom) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', [
        { field: 'effectiveTo', message: 'The end date cannot be before the start date.' },
      ]);
    }
    if (assignment.effectiveTo !== null && assignment.effectiveTo <= effectiveTo) {
      throw new AppError(409, 'ALREADY_ENDED', 'This assignment already ends on or before that date.');
    }
    const before = { effectiveTo: assignment.effectiveTo };
    await assignment.update({ effectiveTo }, { transaction });
    await recordAudit(
      {
        ...auditContext(req),
        action: 'ENTITY_ASSIGNMENT_ENDED',
        resourceType: 'employee',
        resourceId: employeeId,
        oldValue: { assignmentId: Number(assignment.id), entity: assignment.entity.code, ...before },
        newValue: { assignmentId: Number(assignment.id), entity: assignment.entity.code, effectiveTo },
      },
      transaction,
    );
  });
  return getEmployeeHrms(auth, employeeId);
}
