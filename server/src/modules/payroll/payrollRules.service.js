import { Op } from 'sequelize';
import {
  sequelize,
  Employee,
  EmployeeEntityAssignment,
  PayrollAdjustmentType,
  PayrollPenaltyRule,
  PayrollSetting,
  SalaryComponent,
  StatutoryRule,
  StatutorySlab,
} from '../../database/models/index.js';
import { auditContext, recordAudit } from '../../services/audit.service.js';
import { AppError } from '../../utils/AppError.js';
import { requireEntityAccess } from '../hrms/hrms.service.js';

/**
 * Stage 10B — payroll rules: settings per entity (rows 144, 145), statutory rules (row 146), attendance penalty rules
 * (row 147) and adjustment types (row 149). Every rate is entered by the user; nothing is assumed.
 */

const END = '9999-12-31';
const invalid = (field, message) =>
  new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', [{ field, message }]);
const overlaps = (a, b) => a.effectiveFrom <= (b.effectiveTo ?? END) && b.effectiveFrom <= (a.effectiveTo ?? END);
const covering = (date) => ({
  effectiveFrom: { [Op.lte]: date },
  [Op.or]: [{ effectiveTo: null }, { effectiveTo: { [Op.gte]: date } }],
});

function checkDates(v) {
  if (v.effectiveTo && v.effectiveTo < v.effectiveFrom) {
    throw invalid('effectiveTo', 'The end date cannot be before the start date.');
  }
}

function overlapError(clash, what) {
  return new AppError(
    409,
    'RULE_OVERLAP',
    `Another ${what} already applies from ${clash.effectiveFrom}${clash.effectiveTo ? ` to ${clash.effectiveTo}` : ''}. End it first.`,
    [{ field: 'effectiveFrom', message: `Overlaps another active ${what}.` }],
  );
}

async function audit(req, action, resourceType, row, before, after, transaction) {
  await recordAudit(
    {
      ...auditContext(req),
      action,
      resourceType,
      resourceId: row.id,
      ...(before ? { oldValue: before } : {}),
      newValue: after,
    },
    transaction,
  );
}

/** A component of the entity, optionally of one kind. */
async function entityComponent(entityId, componentId, kinds, field, transaction) {
  if (componentId == null) return null;
  const component = await SalaryComponent.findOne({ where: { id: componentId, entityId }, transaction });
  if (!component) throw invalid(field, 'Choose a salary component of this entity.');
  if (kinds && !kinds.includes(component.kind)) {
    const words = {
      EARNING: 'an earning',
      DEDUCTION: 'a deduction',
      EMPLOYER_CONTRIBUTION: 'an employer contribution',
    };
    throw invalid(field, `Choose ${kinds.map((k) => words[k]).join(' or ')}.`);
  }
  return component;
}

/* ---------------- Payroll settings (rows 144, 145) ---------------- */

const presentSetting = (s) => ({
  id: Number(s.id),
  entityId: Number(s.entityId),
  periodStartDay: s.periodStartDay,
  attendanceCutoffDay: s.attendanceCutoffDay,
  paymentDay: s.paymentDay,
  divisorMethod: s.divisorMethod,
  fixedDivisor: s.fixedDivisor,
  rounding: s.rounding,
  effectiveFrom: s.effectiveFrom,
  effectiveTo: s.effectiveTo,
});
const settingSnapshot = (s) => {
  const { id: _i, entityId: _e, ...rest } = presentSetting(s);
  return rest;
};

function checkSetting(v) {
  checkDates(v);
  if (v.divisorMethod === 'FIXED_DAYS' && !v.fixedDivisor) {
    throw invalid('fixedDivisor', 'Enter the number of days to divide by, e.g. 30.');
  }
}

export async function listSettings(auth, { entityId }) {
  const entity = await requireEntityAccess(auth, entityId);
  const rows = await PayrollSetting.findAll({ where: { entityId: entity.id }, order: [['effectiveFrom', 'DESC']] });
  return rows.map(presentSetting);
}

async function ensureSettingFree(v, exceptId, transaction) {
  const others = await PayrollSetting.findAll({
    where: { entityId: v.entityId, ...(exceptId ? { id: { [Op.ne]: exceptId } } : {}) },
    transaction,
  });
  const clash = others.find((o) => overlaps(o, v));
  if (clash) throw overlapError(clash, 'payroll setting');
}

export async function createSetting(auth, body, req) {
  const entity = await requireEntityAccess(auth, body.entityId);
  const values = { ...body, entityId: Number(entity.id), fixedDivisor: body.fixedDivisor ?? null };
  if (values.divisorMethod !== 'FIXED_DAYS') values.fixedDivisor = null;
  checkSetting(values);
  const row = await sequelize.transaction(async (transaction) => {
    await ensureSettingFree(values, null, transaction);
    const created = await PayrollSetting.create(values, { transaction });
    await audit(
      req,
      'PAYROLL_SETTING_CREATED',
      'payroll_setting',
      created,
      null,
      settingSnapshot(created),
      transaction,
    );
    return created;
  });
  return presentSetting(row);
}

export async function updateSetting(auth, id, changes, req) {
  const row = await sequelize.transaction(async (transaction) => {
    const setting = await PayrollSetting.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!setting) throw new AppError(404, 'NOT_FOUND', 'Payroll setting not found.');
    await requireEntityAccess(auth, setting.entityId);
    const before = settingSnapshot(setting);
    const merged = { ...setting.get(), ...changes };
    if (merged.divisorMethod !== 'FIXED_DAYS') {
      merged.fixedDivisor = null;
      changes.fixedDivisor = null;
    }
    checkSetting(merged);
    await ensureSettingFree(merged, setting.id, transaction);
    await setting.update(changes, { transaction });
    await audit(
      req,
      'PAYROLL_SETTING_UPDATED',
      'payroll_setting',
      setting,
      before,
      settingSnapshot(setting),
      transaction,
    );
    return setting;
  });
  return presentSetting(row);
}

/** The payroll setting in force on a date (Stage 10C reads it); null when the entity has none. */
export async function resolvePayrollSetting(entityId, date, { transaction } = {}) {
  return PayrollSetting.findOne({
    where: { entityId, ...covering(date) },
    order: [['effectiveFrom', 'DESC']],
    transaction,
  });
}

/* ---------------- Statutory rules (row 146) ---------------- */

const SLAB_TYPES = ['PT', 'LWF'];
const ruleInclude = () => [
  { model: StatutorySlab, as: 'slabs' },
  { model: SalaryComponent, as: 'deductionComponent', attributes: ['id', 'code', 'name'] },
  { model: SalaryComponent, as: 'employerComponent', attributes: ['id', 'code', 'name'] },
];
const ref = (c) => (c ? { id: Number(c.id), code: c.code, name: c.name } : null);

const presentRule = (r) => ({
  id: Number(r.id),
  entityId: Number(r.entityId),
  ruleType: r.ruleType,
  name: r.name,
  employeeRate: r.employeeRate,
  employerRate: r.employerRate,
  baseComponentIds: (r.baseComponentIds ?? []).map(Number),
  baseCeiling: r.baseCeiling,
  eligibilityMaxGross: r.eligibilityMaxGross,
  deductionComponent: ref(r.deductionComponent),
  employerComponent: ref(r.employerComponent),
  slabs: (r.slabs ?? [])
    .map((s) => ({ fromAmount: s.fromAmount, toAmount: s.toAmount, amount: s.amount, month: s.month }))
    .sort((a, b) => (a.month ?? 0) - (b.month ?? 0) || a.fromAmount - b.fromAmount),
  effectiveFrom: r.effectiveFrom,
  effectiveTo: r.effectiveTo,
  status: r.status,
});
const ruleSnapshot = (r) => {
  const { id: _i, entityId: _e, deductionComponent, employerComponent, ...rest } = presentRule(r);
  return { ...rest, deductionComponent: deductionComponent?.code, employerComponent: employerComponent?.code ?? null };
};

export async function listStatutoryRules(auth, { entityId }) {
  const entity = await requireEntityAccess(auth, entityId);
  const rows = await StatutoryRule.findAll({
    where: { entityId: entity.id },
    include: ruleInclude(),
    order: [
      ['ruleType', 'ASC'],
      ['effectiveFrom', 'DESC'],
    ],
  });
  return rows.map(presentRule);
}

/** Slabs may not overlap within the same month group (all months, or one month). */
function checkSlabs(slabs) {
  const groups = new Map();
  slabs.forEach((s, i) => {
    if (s.toAmount != null && s.toAmount < s.fromAmount) {
      throw invalid(`slabs.${i}.toAmount`, 'The upper limit cannot be below the lower limit.');
    }
    const key = s.month ?? 0;
    groups.set(key, [...(groups.get(key) ?? []), { ...s, i }]);
  });
  for (const list of groups.values()) {
    list.sort((a, b) => a.fromAmount - b.fromAmount);
    for (let j = 1; j < list.length; j += 1) {
      const prev = list[j - 1];
      if (prev.toAmount == null || prev.toAmount >= list[j].fromAmount) {
        throw invalid(`slabs.${list[j].i}.fromAmount`, 'Slabs for the same month overlap.');
      }
    }
  }
}

async function checkRule(v, transaction) {
  checkDates(v);
  await entityComponent(v.entityId, v.deductionComponentId, ['DEDUCTION'], 'deductionComponentId', transaction);
  await entityComponent(
    v.entityId,
    v.employerComponentId,
    ['EMPLOYER_CONTRIBUTION'],
    'employerComponentId',
    transaction,
  );
  if (SLAB_TYPES.includes(v.ruleType)) {
    if (!v.slabs?.length) throw invalid('slabs', 'Add the amount slabs.');
    checkSlabs(v.slabs);
    return;
  }
  if (v.employeeRate == null && v.employerRate == null) {
    throw invalid('employeeRate', 'Enter the employee rate, the employer rate, or both.');
  }
  if (v.employerRate != null && !v.employerComponentId) {
    throw invalid('employerComponentId', 'Choose the employer contribution component for the employer share.');
  }
  if (!v.baseComponentIds?.length) throw invalid('baseComponentIds', 'Choose the components the rate applies to.');
  for (const [i, componentId] of v.baseComponentIds.entries()) {
    await entityComponent(v.entityId, componentId, ['EARNING'], `baseComponentIds.${i}`, transaction);
  }
}

/** One active rule per type and entity on any date (OTHER may have several, told apart by name). */
async function ensureRuleFree(v, exceptId, transaction) {
  if (v.status !== 'ACTIVE') return;
  const others = await StatutoryRule.findAll({
    where: {
      entityId: v.entityId,
      ruleType: v.ruleType,
      status: 'ACTIVE',
      ...(v.ruleType === 'OTHER' ? { name: v.name } : {}),
      ...(exceptId ? { id: { [Op.ne]: exceptId } } : {}),
    },
    transaction,
  });
  const clash = others.find((o) => overlaps(o, v));
  if (clash) throw overlapError(clash, `${v.ruleType} rule`);
}

function ruleValues(v) {
  const slabType = SLAB_TYPES.includes(v.ruleType);
  return {
    ruleType: v.ruleType,
    name: v.name,
    employeeRate: slabType ? null : (v.employeeRate ?? null),
    employerRate: slabType ? null : (v.employerRate ?? null),
    baseComponentIds: slabType ? null : v.baseComponentIds,
    baseCeiling: slabType ? null : (v.baseCeiling ?? null),
    eligibilityMaxGross: v.eligibilityMaxGross ?? null,
    deductionComponentId: v.deductionComponentId,
    employerComponentId: slabType ? null : (v.employerComponentId ?? null),
    effectiveFrom: v.effectiveFrom,
    effectiveTo: v.effectiveTo ?? null,
    status: v.status,
  };
}

async function saveSlabs(rule, v, transaction) {
  await StatutorySlab.destroy({ where: { ruleId: rule.id }, transaction });
  if (SLAB_TYPES.includes(v.ruleType)) {
    await StatutorySlab.bulkCreate(
      v.slabs.map((s) => ({
        ruleId: rule.id,
        fromAmount: s.fromAmount,
        toAmount: s.toAmount ?? null,
        amount: s.amount,
        month: s.month ?? null,
      })),
      { transaction },
    );
  }
}

export async function createStatutoryRule(auth, body, req) {
  const entity = await requireEntityAccess(auth, body.entityId);
  const v = { ...body, entityId: Number(entity.id), status: 'ACTIVE' };
  const id = await sequelize.transaction(async (transaction) => {
    await checkRule(v, transaction);
    await ensureRuleFree(v, null, transaction);
    const rule = await StatutoryRule.create({ entityId: v.entityId, ...ruleValues(v) }, { transaction });
    await saveSlabs(rule, v, transaction);
    const saved = await StatutoryRule.findByPk(rule.id, { include: ruleInclude(), transaction });
    await audit(req, 'STATUTORY_RULE_CREATED', 'statutory_rule', rule, null, ruleSnapshot(saved), transaction);
    return rule.id;
  });
  return presentRule(await StatutoryRule.findByPk(id, { include: ruleInclude() }));
}

export async function updateStatutoryRule(auth, id, changes, req) {
  await sequelize.transaction(async (transaction) => {
    const rule = await StatutoryRule.findByPk(id, { include: ruleInclude(), transaction });
    if (!rule) throw new AppError(404, 'NOT_FOUND', 'Statutory rule not found.');
    await requireEntityAccess(auth, rule.entityId);
    await StatutoryRule.findByPk(rule.id, { transaction, lock: transaction.LOCK.UPDATE });
    const before = ruleSnapshot(rule);
    const current = presentRule(rule);
    const v = {
      ...current,
      deductionComponentId: current.deductionComponent.id,
      employerComponentId: current.employerComponent?.id ?? null,
      ...changes,
      ruleType: rule.ruleType, // the type of a rule never changes; create a new rule instead
      entityId: Number(rule.entityId),
    };
    await checkRule(v, transaction);
    await ensureRuleFree(v, rule.id, transaction);
    await rule.update(ruleValues(v), { transaction });
    await saveSlabs(rule, v, transaction);
    const saved = await StatutoryRule.findByPk(rule.id, { include: ruleInclude(), transaction });
    await audit(req, 'STATUTORY_RULE_UPDATED', 'statutory_rule', rule, before, ruleSnapshot(saved), transaction);
  });
  return presentRule(await StatutoryRule.findByPk(id, { include: ruleInclude() }));
}

/** Active statutory rules of an entity on a date, with their slabs (Stage 10C reads them). */
export async function activeStatutoryRules(entityId, date, { transaction } = {}) {
  return StatutoryRule.findAll({
    where: { entityId, status: 'ACTIVE', ...covering(date) },
    include: [{ model: StatutorySlab, as: 'slabs' }],
    transaction,
  });
}

/* ---------------- Attendance penalty rules (row 147) ---------------- */

const presentPenalty = (p) => ({
  id: Number(p.id),
  entityId: Number(p.entityId),
  employee: p.employee
    ? { id: Number(p.employee.id), displayName: p.employee.displayName, employeeCode: p.employee.employeeCode }
    : null,
  penaltyType: p.penaltyType,
  method: p.method,
  value: p.value,
  freeOccurrences: p.freeOccurrences,
  afterN: p.afterN,
  effectiveFrom: p.effectiveFrom,
  effectiveTo: p.effectiveTo,
  status: p.status,
});
const penaltySnapshot = (p) => {
  const { id: _i, entityId: _e, employee: _p, ...rest } = presentPenalty(p);
  return { ...rest, employeeId: p.employeeId ? Number(p.employeeId) : null };
};
const penaltyInclude = () => [{ model: Employee, as: 'employee', attributes: ['id', 'displayName', 'employeeCode'] }];

export async function listPenaltyRules(auth, { entityId }) {
  const entity = await requireEntityAccess(auth, entityId);
  const rows = await PayrollPenaltyRule.findAll({
    where: { entityId: entity.id },
    include: penaltyInclude(),
    order: [
      ['penaltyType', 'ASC'],
      ['employeeId', 'ASC'],
      ['effectiveFrom', 'DESC'],
    ],
  });
  return rows.map(presentPenalty);
}

function checkPenalty(v) {
  checkDates(v);
  // PER_MINUTE without a value = the person's own pay per minute (daily rate ÷ the day's expected minutes).
  if (v.method === 'FIXED_PER_DAY' && v.value == null) {
    throw invalid('value', 'Enter the amount per day.');
  }
  if (['HALF_DAY_AFTER_N', 'FULL_DAY_AFTER_N'].includes(v.method) && !v.afterN) {
    throw invalid('afterN', 'Enter after how many times a deduction is made, e.g. 3.');
  }
}

async function ensurePenaltyFree(v, exceptId, transaction) {
  if (v.status !== 'ACTIVE') return;
  const others = await PayrollPenaltyRule.findAll({
    where: {
      entityId: v.entityId,
      penaltyType: v.penaltyType,
      employeeId: v.employeeId ?? null,
      status: 'ACTIVE',
      ...(exceptId ? { id: { [Op.ne]: exceptId } } : {}),
    },
    transaction,
  });
  const clash = others.find((o) => overlaps(o, v));
  if (clash) throw overlapError(clash, 'penalty rule for the same people');
}

const penaltyValues = (v) => ({
  penaltyType: v.penaltyType,
  method: v.method,
  value: v.method === 'NONE' || v.method.endsWith('_AFTER_N') ? null : (v.value ?? null),
  freeOccurrences: v.method === 'NONE' ? null : (v.freeOccurrences ?? null),
  afterN: v.method.endsWith('_AFTER_N') ? v.afterN : null,
  effectiveFrom: v.effectiveFrom,
  effectiveTo: v.effectiveTo ?? null,
  status: v.status,
});

export async function createPenaltyRule(auth, body, req) {
  const entity = await requireEntityAccess(auth, body.entityId);
  const v = { ...body, entityId: Number(entity.id), status: 'ACTIVE' };
  checkPenalty(v);
  const id = await sequelize.transaction(async (transaction) => {
    if (v.employeeId) {
      const member = await EmployeeEntityAssignment.findOne({
        where: { entityId: entity.id, employeeId: v.employeeId },
        transaction,
      });
      if (!member) throw invalid('employeeId', 'This person is not assigned to the entity.');
    }
    await ensurePenaltyFree(v, null, transaction);
    const row = await PayrollPenaltyRule.create(
      { entityId: v.entityId, employeeId: v.employeeId ?? null, ...penaltyValues(v) },
      { transaction },
    );
    await audit(req, 'PENALTY_RULE_CREATED', 'payroll_penalty_rule', row, null, penaltySnapshot(row), transaction);
    return row.id;
  });
  return presentPenalty(await PayrollPenaltyRule.findByPk(id, { include: penaltyInclude() }));
}

export async function updatePenaltyRule(auth, id, changes, req) {
  await sequelize.transaction(async (transaction) => {
    const row = await PayrollPenaltyRule.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!row) throw new AppError(404, 'NOT_FOUND', 'Penalty rule not found.');
    await requireEntityAccess(auth, row.entityId);
    const before = penaltySnapshot(row);
    const v = { ...before, ...changes, entityId: Number(row.entityId), penaltyType: row.penaltyType };
    checkPenalty(v);
    await ensurePenaltyFree(v, row.id, transaction);
    await row.update(penaltyValues(v), { transaction });
    await audit(req, 'PENALTY_RULE_UPDATED', 'payroll_penalty_rule', row, before, penaltySnapshot(row), transaction);
  });
  return presentPenalty(await PayrollPenaltyRule.findByPk(id, { include: penaltyInclude() }));
}

/** The penalty rule for a person, type and date: the employee rule wins over the entity rule (row 147). */
export async function resolvePenaltyRule(entityId, employeeId, penaltyType, date, { transaction } = {}) {
  const where = { entityId, penaltyType, status: 'ACTIVE', ...covering(date) };
  return (
    (await PayrollPenaltyRule.findOne({
      where: { ...where, employeeId },
      order: [['effectiveFrom', 'DESC']],
      transaction,
    })) ??
    (await PayrollPenaltyRule.findOne({
      where: { ...where, employeeId: null },
      order: [['effectiveFrom', 'DESC']],
      transaction,
    }))
  );
}

/* ---------------- Adjustment types (row 149) ---------------- */

const presentAdjustmentType = (t) => ({
  id: Number(t.id),
  entityId: Number(t.entityId),
  code: t.code,
  name: t.name,
  kind: t.kind,
  component: ref(t.component),
  reasonRequired: t.reasonRequired,
  status: t.status,
});
const adjustmentSnapshot = (t) => {
  const { id: _i, entityId: _e, component, ...rest } = presentAdjustmentType(t);
  return { ...rest, component: component?.code ?? null };
};
const adjustmentInclude = () => [{ model: SalaryComponent, as: 'component', attributes: ['id', 'code', 'name'] }];

export async function listAdjustmentTypes(auth, { entityId, status }) {
  const entity = await requireEntityAccess(auth, entityId);
  const rows = await PayrollAdjustmentType.findAll({
    where: { entityId: entity.id, ...(status ? { status } : {}) },
    include: adjustmentInclude(),
    order: [['code', 'ASC']],
  });
  return rows.map(presentAdjustmentType);
}

async function ensureAdjustmentCodeFree(entityId, code, exceptId, transaction) {
  const taken = await PayrollAdjustmentType.findOne({
    where: { entityId, code, ...(exceptId ? { id: { [Op.ne]: exceptId } } : {}) },
    transaction,
  });
  if (taken) {
    throw new AppError(409, 'CONFLICT', 'Another adjustment type of this entity already uses this code.', [
      { field: 'code', message: 'Another adjustment type of this entity already uses this code.' },
    ]);
  }
}

export async function createAdjustmentType(auth, body, req) {
  const entity = await requireEntityAccess(auth, body.entityId);
  const id = await sequelize.transaction(async (transaction) => {
    await ensureAdjustmentCodeFree(entity.id, body.code, null, transaction);
    await entityComponent(entity.id, body.componentId, [body.kind], 'componentId', transaction);
    const row = await PayrollAdjustmentType.create(
      { ...body, entityId: entity.id, componentId: body.componentId ?? null, status: 'ACTIVE' },
      { transaction },
    );
    const saved = await PayrollAdjustmentType.findByPk(row.id, { include: adjustmentInclude(), transaction });
    await audit(
      req,
      'ADJUSTMENT_TYPE_CREATED',
      'payroll_adjustment_type',
      row,
      null,
      adjustmentSnapshot(saved),
      transaction,
    );
    return row.id;
  });
  return presentAdjustmentType(await PayrollAdjustmentType.findByPk(id, { include: adjustmentInclude() }));
}

export async function updateAdjustmentType(auth, id, changes, req) {
  await sequelize.transaction(async (transaction) => {
    const row = await PayrollAdjustmentType.findByPk(id, {
      include: adjustmentInclude(),
      transaction,
    });
    if (!row) throw new AppError(404, 'NOT_FOUND', 'Adjustment type not found.');
    await requireEntityAccess(auth, row.entityId);
    if (changes.code && changes.code !== row.code) {
      await ensureAdjustmentCodeFree(row.entityId, changes.code, row.id, transaction);
    }
    const kind = changes.kind ?? row.kind;
    const componentId = changes.componentId !== undefined ? changes.componentId : row.componentId;
    await entityComponent(row.entityId, componentId, [kind], 'componentId', transaction);
    const before = adjustmentSnapshot(row);
    await row.update(changes, { transaction });
    const saved = await PayrollAdjustmentType.findByPk(row.id, { include: adjustmentInclude(), transaction });
    await audit(
      req,
      'ADJUSTMENT_TYPE_UPDATED',
      'payroll_adjustment_type',
      row,
      before,
      adjustmentSnapshot(saved),
      transaction,
    );
  });
  return presentAdjustmentType(await PayrollAdjustmentType.findByPk(id, { include: adjustmentInclude() }));
}
