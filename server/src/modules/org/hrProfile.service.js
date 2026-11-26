import { Op } from 'sequelize';
import {
  sequelize,
  CostCenter,
  Department,
  Designation,
  Employee,
  EmployeeEmploymentRecord,
  EmployeeEntityAssignment,
  EmployeePersonalProfile,
  EmployeeType,
  EmploymentStatus,
  Entity,
  Grade,
  OrgLocation,
  User,
} from '../../database/models/index.js';
import { auditContext, recordAudit } from '../../services/audit.service.js';
import { getEmployeeScope, isInScope } from '../../services/scope.service.js';
import { AppError } from '../../utils/AppError.js';
import { logger } from '../../utils/logger.js';
import { addDays, localDate } from '../../utils/workTime.js';
import { deactivateBySystem } from '../employees/employees.service.js';
import { requireEntityAccess } from '../hrms/hrms.service.js';

/**
 * Stage 11B — the employee HR profile: private personal details (row 25) and the dated employment record per
 * entity (rows 26, 27, 29, 30). The existing employee master stays the only employee record (row 24).
 */

const notFound = () => new AppError(404, 'NOT_FOUND', 'Employee not found.');
const invalid = (field, message) =>
  new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', [{ field, message }]);
const ref = (r, label = 'name') => (r ? { id: Number(r.id), code: r.code, name: r[label] } : null);
const SELF_FIELDS = [
  'personalEmail',
  'personalPhone',
  'address',
  'emergencyName',
  'emergencyRelation',
  'emergencyPhone',
];
const ALL_FIELDS = ['dateOfBirth', 'gender', ...SELF_FIELDS];

/** HR sees people in their scope; everyone sees themselves (with `employee_hr.view_own`). */
async function canSee(auth, employeeId) {
  if (Number(employeeId) === Number(auth.employee.id) && auth.permissions.has('employee_hr.view_own')) return 'SELF';
  if (!auth.permissions.has('employee_hr.view')) return null;
  return isInScope(await getEmployeeScope(auth), employeeId) ? 'HR' : null;
}

const recordInclude = () => [
  { model: Entity, as: 'entity', attributes: ['id', 'code', 'name'] },
  { model: OrgLocation, as: 'location', attributes: ['id', 'code', 'name'] },
  { model: Department, as: 'department', attributes: ['id', 'code', 'name'] },
  { model: Designation, as: 'designation', attributes: ['id', 'code', 'name'] },
  { model: EmployeeType, as: 'employeeType', attributes: ['id', 'code', 'name'] },
  { model: Grade, as: 'grade', attributes: ['id', 'code', 'name'] },
  { model: CostCenter, as: 'costCenter', attributes: ['id', 'code', 'name'] },
  { model: EmploymentStatus, as: 'employmentStatus', attributes: ['id', 'code', 'label', 'countsAsActive'] },
  {
    model: User,
    as: 'createdBy',
    attributes: ['id'],
    include: [{ model: Employee, as: 'employee', attributes: ['id', 'displayName'] }],
  },
];

const presentRecord = (r) => ({
  id: Number(r.id),
  entity: ref(r.entity),
  effectiveFrom: r.effectiveFrom,
  effectiveTo: r.effectiveTo,
  changeType: r.changeType,
  location: ref(r.location),
  department: ref(r.department),
  designation: ref(r.designation),
  employeeType: ref(r.employeeType),
  grade: ref(r.grade),
  costCenter: ref(r.costCenter),
  employmentStatus: r.employmentStatus
    ? { ...ref(r.employmentStatus, 'label'), countsAsActive: r.employmentStatus.countsAsActive }
    : null,
  probationEnd: r.probationEnd,
  noticeDays: r.noticeDays,
  relievingDate: r.relievingDate,
  reason: r.reason,
  createdBy: r.createdBy?.employee?.displayName ?? null,
  createdAt: r.createdAt,
});

const presentPersonal = (p, view) => {
  const out = Object.fromEntries(ALL_FIELDS.map((f) => [f, p?.[f] ?? null]));
  return { ...out, updatedAt: p?.updatedAt ?? null, editableFields: view === 'HR' ? ALL_FIELDS : SELF_FIELDS };
};

export async function getHrProfile(auth, employeeId) {
  const view = await canSee(auth, employeeId);
  const employee = view ? await Employee.findByPk(employeeId) : null;
  if (!employee) throw notFound();
  const [personal, records] = await Promise.all([
    EmployeePersonalProfile.findByPk(employeeId),
    EmployeeEmploymentRecord.findAll({
      where: { employeeId },
      include: recordInclude(),
      order: [
        ['entityId', 'ASC'],
        ['effectiveFrom', 'DESC'],
      ],
    }),
  ]);
  const today = localDate(new Date(), 'Asia/Kolkata');
  const byEntity = new Map();
  for (const r of records) {
    const key = Number(r.entityId);
    const group = byEntity.get(key) ?? { entity: ref(r.entity), current: null, history: [] };
    const item = presentRecord(r);
    if (!group.current && r.effectiveFrom <= today) group.current = item;
    group.history.push(item);
    byEntity.set(key, group);
  }
  return {
    employee: {
      id: Number(employee.id),
      displayName: employee.displayName,
      employeeCode: employee.employeeCode,
      status: employee.status,
      jobTitle: employee.jobTitle,
    },
    view,
    canEdit: view === 'HR' ? auth.permissions.has('employee_hr.manage') : true,
    personal: presentPersonal(personal, view),
    employment: [...byEntity.values()],
  };
}

export async function savePersonal(auth, employeeId, body, req) {
  const view = await canSee(auth, employeeId);
  if (!view) throw notFound();
  if (view === 'HR' && !auth.permissions.has('employee_hr.manage')) {
    throw new AppError(403, 'FORBIDDEN', 'You may view but not change HR profiles.');
  }
  const allowed = view === 'HR' ? ALL_FIELDS : SELF_FIELDS;
  const blocked = Object.keys(body).filter((k) => !allowed.includes(k));
  if (blocked.length) throw invalid(blocked[0], 'Only HR can change this.');
  return sequelize.transaction(async (transaction) => {
    const existing = await EmployeePersonalProfile.findByPk(employeeId, { transaction, lock: transaction.LOCK.UPDATE });
    const values = { ...body, updatedByUserId: auth.user.id };
    const row = existing
      ? await existing.update(values, { transaction })
      : await EmployeePersonalProfile.create({ employeeId, ...values }, { transaction });
    // Private details stay out of the audit log: only which fields changed.
    await recordAudit(
      {
        ...auditContext(req),
        action: 'PERSONAL_PROFILE_UPDATED',
        resourceType: 'employee',
        resourceId: employeeId,
        newValue: { fields: Object.keys(body), bySelf: view === 'SELF' },
      },
      transaction,
    );
    return presentPersonal(row, view);
  });
}

/* ---------------- Employment record ---------------- */

const MASTERS = [
  ['locationId', OrgLocation, 'location'],
  ['departmentId', Department, 'department'],
  ['designationId', Designation, 'designation'],
  ['employeeTypeId', EmployeeType, 'employee type'],
  ['gradeId', Grade, 'grade'],
  ['costCenterId', CostCenter, 'cost centre'],
];

async function checkRecord(entityId, v, transaction) {
  for (const [field, model, label] of MASTERS) {
    if (v[field] == null) continue;
    const row = await model.findOne({ where: { id: v[field], entityId }, transaction });
    if (!row) throw invalid(field, `Choose a ${label} of this entity.`);
    if (row.status !== 'ACTIVE') throw invalid(field, `This ${label} is switched off.`);
  }
  const status = await EmploymentStatus.findByPk(v.employmentStatusId, { transaction });
  if (!status || status.status !== 'ACTIVE') throw invalid('employmentStatusId', 'Choose an active employment status.');
  if (v.changeType === 'SEPARATION') {
    if (status.countsAsActive)
      throw invalid('employmentStatusId', 'A separation needs a status such as Resigned or Relieved.');
    if (!v.relievingDate) throw invalid('relievingDate', 'Enter the relieving date.');
  }
  if (!status.countsAsActive && !v.relievingDate) {
    throw invalid('relievingDate', 'Enter the relieving date: from that day the person becomes inactive.');
  }
  if (v.relievingDate && v.relievingDate < v.effectiveFrom) {
    throw invalid('relievingDate', 'The relieving date cannot be before the start of this record.');
  }
  if (v.probationEnd && v.probationEnd < v.effectiveFrom) {
    throw invalid('probationEnd', 'The probation end cannot be before the start of this record.');
  }
  return status;
}

/** A new dated record; the previous one ends the day before; history is never rewritten (row 26). */
export async function addRecord(auth, employeeId, body, req) {
  if ((await canSee(auth, employeeId)) !== 'HR' || !auth.permissions.has('employee_hr.manage')) {
    throw notFound();
  }
  const entity = await requireEntityAccess(auth, body.entityId);
  const id = await sequelize.transaction(async (transaction) => {
    const member = await EmployeeEntityAssignment.findOne({ where: { entityId: entity.id, employeeId }, transaction });
    if (!member) throw invalid('entityId', 'This person is not assigned to the entity.');
    const previous = await EmployeeEmploymentRecord.findAll({
      where: { employeeId, entityId: entity.id },
      order: [['effectiveFrom', 'DESC']],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    const latest = previous[0];
    if (!latest && body.changeType !== 'JOINING') throw invalid('changeType', 'The first record is the joining.');
    if (latest && body.changeType === 'JOINING')
      throw invalid('changeType', 'This person already has a joining record.');
    if (latest && body.effectiveFrom <= latest.effectiveFrom) {
      throw invalid(
        'effectiveFrom',
        `Start after the current record (${latest.effectiveFrom}); history is never rewritten.`,
      );
    }
    // Unchanged fields carry over from the current record, so a promotion only needs the new designation.
    const carried = latest
      ? Object.fromEntries(
          [...MASTERS.map(([f]) => f), 'employmentStatusId', 'probationEnd', 'noticeDays'].map((f) => [f, latest[f]]),
        )
      : {};
    // A probation that already ended before this record starts is not carried over.
    if (carried.probationEnd && carried.probationEnd < body.effectiveFrom) carried.probationEnd = null;
    const values = { ...carried, ...body, entityId: entity.id, employeeId };
    await checkRecord(entity.id, values, transaction);
    if (latest && (!latest.effectiveTo || latest.effectiveTo >= body.effectiveFrom)) {
      await latest.update({ effectiveTo: addDays(body.effectiveFrom, -1) }, { transaction });
    }
    const row = await EmployeeEmploymentRecord.create({ ...values, createdByUserId: auth.user.id }, { transaction });
    await recordAudit(
      {
        ...auditContext(req),
        action: 'EMPLOYMENT_RECORD_ADDED',
        resourceType: 'employee',
        resourceId: employeeId,
        newValue: { entity: entity.code, changeType: body.changeType, effectiveFrom: body.effectiveFrom },
        reason: body.reason,
      },
      transaction,
    );
    return row.id;
  });
  const applied = await applyForEmployee(employeeId);
  const row = await EmployeeEmploymentRecord.findByPk(id, { include: recordInclude() });
  return { record: presentRecord(row), applied };
}

/* ---------------- Applying what is due today (decisions 2, 3) ---------------- */

/** The record in force today for each entity of a person. */
async function currentRecords(employeeId, transaction) {
  const rows = await EmployeeEmploymentRecord.findAll({
    where: { employeeId },
    include: [
      { model: Entity, as: 'entity', attributes: ['id', 'timezone'] },
      { model: Designation, as: 'designation', attributes: ['name'] },
      { model: EmploymentStatus, as: 'employmentStatus', attributes: ['code', 'countsAsActive'] },
    ],
    order: [['effectiveFrom', 'DESC']],
    transaction,
  });
  const out = new Map();
  for (const r of rows) {
    const today = localDate(new Date(), r.entity.timezone);
    if (r.effectiveFrom <= today && !out.has(Number(r.entityId))) out.set(Number(r.entityId), { record: r, today });
  }
  return [...out.values()];
}

/**
 * Brings the employee master in line with the record in force: the designation fills the job title
 * (decision 3); a separated person becomes inactive from the relieving date (decision 2) — unless they still
 * have an active record in another entity.
 */
export async function applyForEmployee(employeeId) {
  const employee = await Employee.findByPk(employeeId);
  if (!employee) return null;
  const current = await currentRecords(employeeId);
  if (!current.length) return { jobTitle: null, deactivated: false };
  const primary = await EmployeeEntityAssignment.findOne({ where: { employeeId, isPrimary: true, effectiveTo: null } });
  const main = current.find((c) => Number(c.record.entityId) === Number(primary?.entityId)) ?? current[0];
  let jobTitle = null;
  if (main.record.designation && employee.jobTitle !== main.record.designation.name) {
    await employee.update({ jobTitle: main.record.designation.name });
    jobTitle = main.record.designation.name;
  }
  const separated = current.filter(
    (c) => !c.record.employmentStatus.countsAsActive && c.record.relievingDate && c.record.relievingDate <= c.today,
  );
  const stillActive = current.some((c) => c.record.employmentStatus.countsAsActive);
  let deactivated = false;
  let problem = null;
  if (separated.length && !stillActive && employee.status === 'ACTIVE') {
    try {
      deactivated = await deactivateBySystem(employeeId, `Relieved on ${separated[0].record.relievingDate}`);
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      problem = error.message;
    }
  }
  return { jobTitle, deactivated, problem };
}

/** Worker, once a day: applies every record that became due (rows 26, 27). */
export async function applyDueChanges({ log = logger } = {}) {
  const yesterday = addDays(localDate(new Date(), 'Asia/Kolkata'), -2);
  const rows = await EmployeeEmploymentRecord.findAll({
    attributes: ['employeeId'],
    where: {
      [Op.or]: [{ effectiveFrom: { [Op.gte]: yesterday } }, { relievingDate: { [Op.gte]: yesterday } }],
    },
    group: ['employeeId'],
    raw: true,
  });
  const summary = { people: 0, jobTitles: 0, deactivated: 0, problems: 0 };
  for (const { employeeId } of rows) {
    const result = await applyForEmployee(employeeId);
    summary.people += 1;
    if (result?.jobTitle) summary.jobTitles += 1;
    if (result?.deactivated) summary.deactivated += 1;
    if (result?.problem) {
      summary.problems += 1;
      log.warn({ employeeId, problem: result.problem }, 'Could not apply a separation');
    }
  }
  return summary;
}
