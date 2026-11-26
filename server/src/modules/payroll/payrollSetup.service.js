import { Op } from 'sequelize';
import { sequelize, SalaryComponent, SalaryStructure, SalaryStructureComponent } from '../../database/models/index.js';
import { auditContext, recordAudit } from '../../services/audit.service.js';
import { AppError } from '../../utils/AppError.js';
import { requireEntityAccess } from '../hrms/hrms.service.js';
import { FormulaError, calculateStructure, planStructure } from './salaryFormula.js';

/** Salary components (row 140) and salary structures with their component rules (row 141). */

const invalid = (field, message) =>
  new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', [{ field, message }]);

/* ---------------- Components ---------------- */

export const presentComponent = (c) => ({
  id: Number(c.id),
  entityId: Number(c.entityId),
  code: c.code,
  name: c.name,
  kind: c.kind,
  nature: c.nature,
  isTaxable: c.isTaxable,
  affectedByLop: c.affectedByLop,
  displayOrder: c.displayOrder,
  status: c.status,
});
const componentSnapshot = (c) => {
  const { id: _i, entityId: _e, ...rest } = presentComponent(c);
  return rest;
};

export async function listComponents(auth, { entityId, status }) {
  const entity = await requireEntityAccess(auth, entityId);
  const rows = await SalaryComponent.findAll({
    where: { entityId: entity.id, ...(status ? { status } : {}) },
    order: [
      ['displayOrder', 'ASC'],
      ['code', 'ASC'],
    ],
  });
  return rows.map(presentComponent);
}

async function findComponent(auth, id, options = {}) {
  const row = await SalaryComponent.findByPk(id, options);
  if (!row) throw new AppError(404, 'NOT_FOUND', 'Salary component not found.');
  await requireEntityAccess(auth, row.entityId);
  return row;
}

async function ensureComponentCodeFree(entityId, code, exceptId, transaction) {
  const taken = await SalaryComponent.findOne({
    where: { entityId, code, ...(exceptId ? { id: { [Op.ne]: exceptId } } : {}) },
    transaction,
  });
  if (taken) {
    throw new AppError(409, 'CONFLICT', 'Another component of this entity already uses this code.', [
      { field: 'code', message: 'Another component of this entity already uses this code.' },
    ]);
  }
}

export async function createComponent(auth, body, req) {
  const entity = await requireEntityAccess(auth, body.entityId);
  const row = await sequelize.transaction(async (transaction) => {
    await ensureComponentCodeFree(entity.id, body.code, null, transaction);
    const created = await SalaryComponent.create({ ...body, entityId: entity.id, status: 'ACTIVE' }, { transaction });
    await recordAudit(
      {
        ...auditContext(req),
        action: 'SALARY_COMPONENT_CREATED',
        resourceType: 'salary_component',
        resourceId: created.id,
        newValue: { entity: entity.code, ...componentSnapshot(created) },
      },
      transaction,
    );
    return created;
  });
  return presentComponent(row);
}

export async function updateComponent(auth, id, changes, req) {
  const row = await sequelize.transaction(async (transaction) => {
    const component = await findComponent(auth, id, { transaction, lock: transaction.LOCK.UPDATE });
    if (changes.code && changes.code !== component.code) {
      const used = await SalaryStructureComponent.count({ where: { componentId: component.id }, transaction });
      if (used) {
        throw invalid('code', 'This component is used in a salary structure, so its code cannot change any more.');
      }
      await ensureComponentCodeFree(component.entityId, changes.code, component.id, transaction);
    }
    if (changes.kind && changes.kind !== component.kind) {
      const used = await SalaryStructureComponent.count({ where: { componentId: component.id }, transaction });
      if (used) throw invalid('kind', 'This component is used in a salary structure, so its type cannot change.');
    }
    const before = componentSnapshot(component);
    await component.update(changes, { transaction });
    await recordAudit(
      {
        ...auditContext(req),
        action: 'SALARY_COMPONENT_UPDATED',
        resourceType: 'salary_component',
        resourceId: component.id,
        oldValue: before,
        newValue: componentSnapshot(component),
      },
      transaction,
    );
    return component;
  });
  return presentComponent(row);
}

/* ---------------- Structures ---------------- */

const structureInclude = () => [
  {
    model: SalaryStructureComponent,
    as: 'lines',
    include: [
      { model: SalaryComponent, as: 'component' },
      { model: SalaryComponent, as: 'percentOf', attributes: ['id', 'code', 'name'] },
    ],
  },
];

const presentLine = (l) => ({
  id: Number(l.id),
  componentId: Number(l.componentId),
  code: l.component?.code,
  name: l.component?.name,
  kind: l.component?.kind,
  calcMethod: l.calcMethod,
  amount: l.amount,
  percent: l.percent,
  percentOfComponentId: l.percentOfComponentId ? Number(l.percentOfComponentId) : null,
  percentOfCode: l.percentOf?.code ?? null,
  formula: l.formula,
  sequence: l.sequence,
});

export const presentStructure = (s) => ({
  id: Number(s.id),
  entityId: Number(s.entityId),
  code: s.code,
  name: s.name,
  applicableCategory: s.applicableCategory,
  effectiveFrom: s.effectiveFrom,
  effectiveTo: s.effectiveTo,
  status: s.status,
  lines: (s.lines ?? []).map(presentLine).sort((a, b) => a.sequence - b.sequence || a.code.localeCompare(b.code)),
});
const structureSnapshot = (s) => {
  const { id: _i, entityId: _e, lines, ...rest } = presentStructure(s);
  return {
    ...rest,
    lines: lines.map((l) => ({
      code: l.code,
      calcMethod: l.calcMethod,
      amount: l.amount,
      percent: l.percent,
      percentOf: l.percentOfCode,
      formula: l.formula,
    })),
  };
};

export async function listStructures(auth, { entityId, status }) {
  const entity = await requireEntityAccess(auth, entityId);
  const rows = await SalaryStructure.findAll({
    where: { entityId: entity.id, ...(status ? { status } : {}) },
    include: structureInclude(),
    order: [['code', 'ASC']],
  });
  return rows.map(presentStructure);
}

export async function findStructure(auth, id, options = {}) {
  const row = await SalaryStructure.findByPk(id, { ...options, include: structureInclude() });
  if (!row) throw new AppError(404, 'NOT_FOUND', 'Salary structure not found.');
  await requireEntityAccess(auth, row.entityId);
  return row;
}

export async function getStructure(auth, id) {
  return presentStructure(await findStructure(auth, id));
}

/**
 * Checks the lines against the entity's components and the structure maths (unknown codes, loops, a second
 * balance). Returns the lines ready to store plus the plan's input.
 */
async function prepareLines(entityId, lines, transaction) {
  const ids = [...new Set(lines.flatMap((l) => [l.componentId, l.percentOfComponentId].filter(Boolean)))];
  const components = await SalaryComponent.findAll({ where: { id: ids, entityId }, transaction });
  const byId = new Map(components.map((c) => [Number(c.id), c]));
  const seen = new Set();
  lines.forEach((line, i) => {
    const field = `lines.${i}`;
    const component = byId.get(Number(line.componentId));
    if (!component) throw invalid(`${field}.componentId`, 'Choose a component of this entity.');
    if (seen.has(component.id)) throw invalid(`${field}.componentId`, `${component.code} is listed twice.`);
    seen.add(component.id);
    if (line.calcMethod === 'FIXED' && line.amount == null) throw invalid(`${field}.amount`, 'Enter the amount.');
    if (line.calcMethod === 'PERCENT' && line.percent == null) throw invalid(`${field}.percent`, 'Enter the percent.');
    if (line.calcMethod === 'FORMULA' && !line.formula) throw invalid(`${field}.formula`, 'Enter the formula.');
    if (line.percentOfComponentId && !byId.get(Number(line.percentOfComponentId))) {
      throw invalid(`${field}.percentOfComponentId`, 'Choose a component of this entity.');
    }
  });
  const planned = lines.map((line) => {
    const component = byId.get(Number(line.componentId));
    return {
      code: component.code,
      kind: component.kind,
      calcMethod: line.calcMethod,
      amount: line.amount ?? null,
      percent: line.percent ?? null,
      percentOfCode:
        line.calcMethod === 'PERCENT' && line.percentOfComponentId
          ? byId.get(Number(line.percentOfComponentId)).code
          : null,
      formula: line.formula ?? null,
    };
  });
  try {
    planStructure(planned);
  } catch (error) {
    if (error instanceof FormulaError) throw invalid('lines', error.message);
    throw error;
  }
  const rows = lines.map((line, i) => ({
    componentId: line.componentId,
    calcMethod: line.calcMethod,
    amount: line.calcMethod === 'FIXED' ? line.amount : null,
    percent: line.calcMethod === 'PERCENT' ? line.percent : null,
    percentOfComponentId: line.calcMethod === 'PERCENT' ? (line.percentOfComponentId ?? null) : null,
    formula: line.calcMethod === 'FORMULA' ? line.formula.trim() : null,
    sequence: i + 1,
  }));
  return rows;
}

async function ensureStructureCodeFree(entityId, code, exceptId, transaction) {
  const taken = await SalaryStructure.findOne({
    where: { entityId, code, ...(exceptId ? { id: { [Op.ne]: exceptId } } : {}) },
    transaction,
  });
  if (taken) {
    throw new AppError(409, 'CONFLICT', 'Another structure of this entity already uses this code.', [
      { field: 'code', message: 'Another structure of this entity already uses this code.' },
    ]);
  }
}

function checkDates(v) {
  if (v.effectiveTo && v.effectiveTo < v.effectiveFrom) {
    throw invalid('effectiveTo', 'The end date cannot be before the start date.');
  }
}

export async function createStructure(auth, { lines, ...body }, req) {
  const entity = await requireEntityAccess(auth, body.entityId);
  checkDates(body);
  const id = await sequelize.transaction(async (transaction) => {
    await ensureStructureCodeFree(entity.id, body.code, null, transaction);
    const rows = await prepareLines(entity.id, lines, transaction);
    const structure = await SalaryStructure.create(
      { ...body, entityId: entity.id, status: 'ACTIVE', createdByUserId: auth.user.id },
      { transaction },
    );
    await SalaryStructureComponent.bulkCreate(
      rows.map((r) => ({ ...r, structureId: structure.id })),
      { transaction },
    );
    const saved = await SalaryStructure.findByPk(structure.id, { include: structureInclude(), transaction });
    await recordAudit(
      {
        ...auditContext(req),
        action: 'SALARY_STRUCTURE_CREATED',
        resourceType: 'salary_structure',
        resourceId: structure.id,
        newValue: { entity: entity.code, ...structureSnapshot(saved) },
      },
      transaction,
    );
    return structure.id;
  });
  return getStructure(auth, id);
}

export async function updateStructure(auth, id, { lines, ...changes }, req) {
  await sequelize.transaction(async (transaction) => {
    const structure = await findStructure(auth, id, { transaction });
    await SalaryStructure.findByPk(structure.id, { transaction, lock: transaction.LOCK.UPDATE });
    checkDates({ ...structure.get(), ...changes });
    if (changes.code && changes.code !== structure.code) {
      await ensureStructureCodeFree(structure.entityId, changes.code, structure.id, transaction);
    }
    const before = structureSnapshot(structure);
    await structure.update(changes, { transaction });
    if (lines) {
      // Lines are replaced as a whole; salaries already calculated keep their own snapshot (Stage 10C).
      const rows = await prepareLines(structure.entityId, lines, transaction);
      await SalaryStructureComponent.destroy({ where: { structureId: structure.id }, transaction });
      await SalaryStructureComponent.bulkCreate(
        rows.map((r) => ({ ...r, structureId: structure.id })),
        { transaction },
      );
    }
    const saved = await SalaryStructure.findByPk(structure.id, { include: structureInclude(), transaction });
    await recordAudit(
      {
        ...auditContext(req),
        action: 'SALARY_STRUCTURE_UPDATED',
        resourceType: 'salary_structure',
        resourceId: structure.id,
        oldValue: before,
        newValue: structureSnapshot(saved),
      },
      transaction,
    );
  });
  return getStructure(auth, id);
}

/** The structure's lines in the form the calculator uses. */
export function calculatorLines(structure) {
  return presentStructure(structure).lines.map((l) => ({
    code: l.code,
    name: l.name,
    kind: l.kind,
    calcMethod: l.calcMethod,
    amount: l.amount,
    percent: l.percent,
    percentOfCode: l.percentOfCode,
    formula: l.formula,
  }));
}

/** Monthly breakdown of a structure for a gross (the "try it" preview, and the salary assignment view). */
export function breakdown(structure, gross) {
  const lines = calculatorLines(structure);
  try {
    const result = calculateStructure(lines, gross);
    return {
      gross,
      lines: lines.map((l) => ({ code: l.code, name: l.name, kind: l.kind, amount: result.amounts[l.code] })),
      totals: result.totals,
      warnings: result.warnings,
    };
  } catch (error) {
    if (error instanceof FormulaError) {
      throw new AppError(400, 'FORMULA_ERROR', error.message);
    }
    throw error;
  }
}

export async function previewStructure(auth, id, gross) {
  return breakdown(await findStructure(auth, id), gross);
}
