import { Op } from 'sequelize';
import {
  sequelize,
  CostCenter,
  Department,
  Designation,
  DocumentType,
  Employee,
  EmployeeEntityAssignment,
  EmployeeType,
  EmploymentStatus,
  Grade,
  OrgLocation,
} from '../../database/models/index.js';
import { auditContext, recordAudit } from '../../services/audit.service.js';
import { AppError } from '../../utils/AppError.js';
import { requireEntityAccess } from '../hrms/hrms.service.js';

/**
 * Stage 11A — organisation masters (rows 13–20, 22). One service for all of them: per-entity lists (locations,
 * departments, designations, employee types, grades, cost centres) and company-wide lists (employment statuses,
 * document types). Records are deactivated, never deleted.
 */

const person = (e) => (e ? { id: Number(e.id), displayName: e.displayName, employeeCode: e.employeeCode } : null);
const ref = (r) => (r ? { id: Number(r.id), code: r.code, name: r.name } : null);
const invalid = (field, message) =>
  new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', [{ field, message }]);

export const KINDS = {
  locations: { model: OrgLocation, perEntity: true, label: 'Location', fields: ['code', 'name', 'address'] },
  departments: {
    model: Department,
    perEntity: true,
    label: 'Department',
    fields: ['code', 'name', 'parentDepartmentId', 'managerEmployeeId'],
    include: () => [
      { model: Department, as: 'parent', attributes: ['id', 'code', 'name'] },
      { model: Employee, as: 'manager', attributes: ['id', 'displayName', 'employeeCode'] },
    ],
  },
  designations: {
    model: Designation,
    perEntity: true,
    label: 'Designation',
    fields: ['code', 'name', 'departmentId'],
    include: () => [{ model: Department, as: 'department', attributes: ['id', 'code', 'name'] }],
  },
  'employee-types': { model: EmployeeType, perEntity: true, label: 'Employee type', fields: ['code', 'name'] },
  grades: { model: Grade, perEntity: true, label: 'Grade', fields: ['code', 'name', 'description'] },
  'cost-centers': { model: CostCenter, perEntity: true, label: 'Cost centre', fields: ['code', 'name'] },
  'employment-statuses': {
    model: EmploymentStatus,
    perEntity: false,
    label: 'Employment status',
    fields: ['code', 'label', 'countsAsActive'],
  },
  'document-types': {
    model: DocumentType,
    perEntity: false,
    label: 'Document type',
    fields: ['code', 'name', 'hrOnly', 'required', 'hasExpiry', 'employeeCanUpload'],
  },
};

function kindOf(kind) {
  const k = KINDS[kind];
  if (!k) throw new AppError(404, 'NOT_FOUND', 'Unknown list.');
  return k;
}

function present(kind, r) {
  const k = KINDS[kind];
  const out = { id: Number(r.id), status: r.status };
  if (k.perEntity) out.entityId = Number(r.entityId);
  for (const f of k.fields) out[f] = r[f] ?? null;
  for (const f of ['parentDepartmentId', 'managerEmployeeId', 'departmentId'])
    if (out[f] != null) out[f] = Number(out[f]);
  if (kind === 'departments') {
    out.parent = ref(r.parent);
    out.manager = person(r.manager);
  }
  if (kind === 'designations') out.department = ref(r.department);
  if (kind === 'employment-statuses') out.isSystem = r.isSystem;
  return out;
}
const snapshot = (kind, r) => {
  const { id: _i, entityId: _e, parent: _p, manager: _m, department: _d, ...rest } = present(kind, r);
  return rest;
};

export async function listMaster(auth, kind, { entityId, status, q }) {
  const k = kindOf(kind);
  const where = {};
  if (k.perEntity) {
    if (!entityId) throw invalid('entityId', 'Choose the entity.');
    where.entityId = (await requireEntityAccess(auth, entityId)).id;
  }
  if (status) where.status = status;
  if (q) {
    const like = { [Op.like]: `%${q.replace(/[%_\\]/g, '\\$&')}%` };
    where[Op.or] = [{ code: like }, { [k.fields.includes('label') ? 'label' : 'name']: like }];
  }
  const rows = await k.model.findAll({ where, include: k.include?.(), order: [['code', 'ASC']], limit: 1000 });
  return rows.map((r) => present(kind, r));
}

async function findRecord(auth, kind, id, transaction) {
  const k = kindOf(kind);
  const row = await k.model.findByPk(id, { transaction, lock: transaction?.LOCK.UPDATE });
  if (!row) throw new AppError(404, 'NOT_FOUND', `${k.label} not found.`);
  if (k.perEntity) await requireEntityAccess(auth, row.entityId);
  return row;
}

async function ensureCodeFree(kind, entityId, code, exceptId, transaction) {
  const k = KINDS[kind];
  const taken = await k.model.findOne({
    where: { code, ...(k.perEntity ? { entityId } : {}), ...(exceptId ? { id: { [Op.ne]: exceptId } } : {}) },
    transaction,
  });
  if (taken) {
    throw new AppError(409, 'CONFLICT', `Another ${k.label.toLowerCase()} already uses this code.`, [
      { field: 'code', message: `Another ${k.label.toLowerCase()} already uses this code.` },
    ]);
  }
}

/** Department rules (row 14): parent in the same entity, active, and never a loop; manager assigned to the entity. */
async function checkDepartment(v, selfId, transaction) {
  if (v.parentDepartmentId) {
    if (selfId && Number(v.parentDepartmentId) === Number(selfId)) {
      throw invalid('parentDepartmentId', 'A department cannot be its own parent.');
    }
    let cursor = await Department.findOne({ where: { id: v.parentDepartmentId, entityId: v.entityId }, transaction });
    if (!cursor) throw invalid('parentDepartmentId', 'Choose a department of this entity.');
    if (cursor.status !== 'ACTIVE') throw invalid('parentDepartmentId', 'The parent department is inactive.');
    const seen = new Set();
    while (cursor) {
      if (selfId && Number(cursor.id) === Number(selfId)) {
        throw invalid('parentDepartmentId', 'This would make a loop: the parent is inside this department.');
      }
      if (seen.has(Number(cursor.id))) break;
      seen.add(Number(cursor.id));
      cursor = cursor.parentDepartmentId ? await Department.findByPk(cursor.parentDepartmentId, { transaction }) : null;
    }
  }
  if (v.managerEmployeeId) {
    const member = await EmployeeEntityAssignment.findOne({
      where: { entityId: v.entityId, employeeId: v.managerEmployeeId },
      transaction,
    });
    if (!member) throw invalid('managerEmployeeId', 'The manager must be assigned to this entity.');
  }
}

async function checkDesignation(v, transaction) {
  if (!v.departmentId) return;
  const dept = await Department.findOne({ where: { id: v.departmentId, entityId: v.entityId }, transaction });
  if (!dept) throw invalid('departmentId', 'Choose a department of this entity.');
}

async function checkRules(kind, v, selfId, transaction) {
  if (kind === 'departments') await checkDepartment(v, selfId, transaction);
  if (kind === 'designations') await checkDesignation(v, transaction);
}

async function audit(req, action, kind, row, oldValue, newValue, transaction) {
  await recordAudit(
    {
      ...auditContext(req),
      action,
      resourceType: `org_${kind.replace(/-/g, '_')}`,
      resourceId: row.id,
      ...(oldValue ? { oldValue } : {}),
      newValue,
    },
    transaction,
  );
}

/** Creates a record; the import passes its own transaction (then only the new id is returned). */
export async function createMaster(auth, kind, body, req, { transaction: outer } = {}) {
  const k = kindOf(kind);
  const entityId = k.perEntity ? Number((await requireEntityAccess(auth, body.entityId)).id) : null;
  const work = async (transaction) => {
    await ensureCodeFree(kind, entityId, body.code, null, transaction);
    const values = { ...body, ...(k.perEntity ? { entityId } : {}), status: 'ACTIVE' };
    await checkRules(kind, values, null, transaction);
    const row = await k.model.create(values, { transaction });
    await audit(req, 'ORG_MASTER_CREATED', kind, row, null, snapshot(kind, row), transaction);
    return row.id;
  };
  if (outer) return { id: Number(await work(outer)) };
  const id = await sequelize.transaction(work);
  return present(kind, await k.model.findByPk(id, { include: k.include?.() }));
}

export async function updateMaster(auth, kind, id, changes, req) {
  const k = kindOf(kind);
  await sequelize.transaction(async (transaction) => {
    const row = await findRecord(auth, kind, id, transaction);
    const before = snapshot(kind, row);
    if (changes.code && changes.code !== row.code) {
      if (row.isSystem) throw invalid('code', 'The code of a built-in status cannot change.');
      await ensureCodeFree(kind, row.entityId, changes.code, row.id, transaction);
    }
    const merged = { ...row.get(), ...changes };
    await checkRules(kind, merged, row.id, transaction);
    if (kind === 'departments' && changes.status === 'INACTIVE' && row.status === 'ACTIVE') {
      const children = await Department.count({ where: { parentDepartmentId: row.id, status: 'ACTIVE' }, transaction });
      if (children) {
        throw new AppError(409, 'IN_USE', 'Active departments sit under this one. Move or deactivate them first.');
      }
    }
    if (kind === 'employment-statuses' && row.code === 'ACTIVE' && changes.status === 'INACTIVE') {
      throw new AppError(409, 'IN_USE', 'The Active status cannot be switched off.');
    }
    await row.update(changes, { transaction });
    await audit(req, 'ORG_MASTER_UPDATED', kind, row, before, snapshot(kind, row), transaction);
  });
  return present(kind, await k.model.findByPk(id, { include: k.include?.() }));
}
