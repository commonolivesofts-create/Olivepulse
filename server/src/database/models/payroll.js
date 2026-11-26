import { DataTypes, Model } from 'sequelize';
import { jsonColumn } from './jsonColumn.js';

export const COMPONENT_KINDS = ['EARNING', 'DEDUCTION', 'EMPLOYER_CONTRIBUTION'];
export const COMPONENT_NATURES = ['FIXED', 'VARIABLE'];
export const CALC_METHODS = ['FIXED', 'PERCENT', 'FORMULA', 'BALANCE'];
export const CHANGE_TYPES = ['INITIAL', 'INCREASE', 'DECREASE', 'PROMOTION', 'CORRECTION'];
export const ASSIGNMENT_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'];

export class SalaryComponent extends Model {}
export class SalaryStructure extends Model {}
export class SalaryStructureComponent extends Model {}
export class EmployeeSalaryAssignment extends Model {}
export class SalaryHold extends Model {}
export class EmployeePayrollProfile extends Model {}
export class PayrollSetting extends Model {}
export class StatutoryRule extends Model {}
export class StatutorySlab extends Model {}
export class PayrollPenaltyRule extends Model {}
export class PayrollAdjustmentType extends Model {}
export class PayrollRun extends Model {}
export class PayrollEmployee extends Model {}
export class PayrollLine extends Model {}
export class EmployeePenalty extends Model {}
export class EmployeePenaltyAttachment extends Model {}
export class PayrollAdjustment extends Model {}
export class EmployeeLoan extends Model {}
export class Payslip extends Model {}
export class SalaryPayment extends Model {}
export class PayrollQuery extends Model {}
export class PayrollQueryAttachment extends Model {}
export class BankPaymentExport extends Model {}
export class FinalSettlement extends Model {}

export const QUERY_TYPES = ['WRONG_AMOUNT', 'MISSING_ITEM', 'DEDUCTION', 'OTHER'];
export const QUERY_STATUSES = ['OPEN', 'IN_REVIEW', 'RESOLVED', 'REJECTED'];
export const SETTLEMENT_STATUSES = ['DRAFT', 'APPROVED', 'PAID', 'CANCELLED'];

export const PAYMENT_STATUSES = ['PENDING', 'PAID', 'ON_HOLD'];

export const PENALTY_STATUSES = ['PROPOSED', 'APPROVED', 'REJECTED', 'REVERSED'];
export const ADJUSTMENT_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'];
export const LOAN_TYPES = ['LOAN', 'ADVANCE'];
export const LOAN_STATUSES = ['PENDING', 'ACTIVE', 'CLOSED', 'CANCELLED'];

export const RUN_STATUSES = ['DRAFT', 'APPROVED', 'LOCKED'];
export const LINE_TYPES = ['EARNING', 'DEDUCTION', 'EMPLOYER'];

export const DIVISOR_METHODS = ['CALENDAR_DAYS', 'FIXED_DAYS', 'WORKING_DAYS'];
export const ROUNDING = ['NONE', 'NEAREST_RUPEE'];
export const STATUTORY_TYPES = ['PF', 'ESIC', 'PT', 'LWF', 'OTHER'];
export const PENALTY_TYPES = ['LATE', 'EARLY', 'SHORT_HOURS'];
export const PENALTY_METHODS = ['NONE', 'PER_MINUTE', 'FIXED_PER_DAY', 'HALF_DAY_AFTER_N', 'FULL_DAY_AFTER_N'];

/** DECIMAL comes back from MySQL / MariaDB as a string; read it as a number. */
const decimal = (name, precision, scale, allowNull) => ({
  type: DataTypes.DECIMAL(precision, scale),
  allowNull,
  get() {
    const value = this.getDataValue(name);
    return value == null ? null : Number(value);
  },
});
const pk = () => ({ type: DataTypes.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true });
const ref = (allowNull = false) => ({ type: DataTypes.BIGINT.UNSIGNED, allowNull });

/** Stage 10A models (blueprint tables 66–71). */
/** @param {import('sequelize').Sequelize} sequelize */
export function initPayrollModels(sequelize) {
  SalaryComponent.init(
    {
      id: pk(),
      entityId: ref(),
      code: { type: DataTypes.STRING(20), allowNull: false },
      name: { type: DataTypes.STRING(100), allowNull: false },
      kind: { type: DataTypes.STRING(30), allowNull: false },
      nature: { type: DataTypes.STRING(10), allowNull: false, defaultValue: 'FIXED' },
      isTaxable: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
      affectedByLop: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
      displayOrder: { type: DataTypes.SMALLINT.UNSIGNED, allowNull: false, defaultValue: 0 },
      status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'ACTIVE' },
    },
    { sequelize, tableName: 'salary_components', modelName: 'SalaryComponent' },
  );

  SalaryStructure.init(
    {
      id: pk(),
      entityId: ref(),
      code: { type: DataTypes.STRING(20), allowNull: false },
      name: { type: DataTypes.STRING(100), allowNull: false },
      applicableCategory: { type: DataTypes.STRING(100), allowNull: true },
      effectiveFrom: { type: DataTypes.DATEONLY, allowNull: false },
      effectiveTo: { type: DataTypes.DATEONLY, allowNull: true },
      status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'ACTIVE' },
      createdByUserId: ref(true),
    },
    { sequelize, tableName: 'salary_structures', modelName: 'SalaryStructure' },
  );

  SalaryStructureComponent.init(
    {
      id: pk(),
      structureId: ref(),
      componentId: ref(),
      calcMethod: { type: DataTypes.STRING(10), allowNull: false },
      amount: decimal('amount', 12, 2, true),
      percent: decimal('percent', 7, 4, true),
      percentOfComponentId: ref(true),
      formula: { type: DataTypes.STRING(500), allowNull: true },
      sequence: { type: DataTypes.SMALLINT.UNSIGNED, allowNull: false, defaultValue: 0 },
    },
    { sequelize, tableName: 'salary_structure_components', modelName: 'SalaryStructureComponent' },
  );

  EmployeeSalaryAssignment.init(
    {
      id: pk(),
      employeeId: ref(),
      entityId: ref(),
      structureId: ref(),
      baseAmount: decimal('baseAmount', 12, 2, false),
      effectiveFrom: { type: DataTypes.DATEONLY, allowNull: false },
      effectiveTo: { type: DataTypes.DATEONLY, allowNull: true },
      changeType: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'INITIAL' },
      reason: { type: DataTypes.STRING(500), allowNull: false },
      status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'PENDING' },
      approvedByUserId: ref(true),
      approvedAt: { type: DataTypes.DATE(3), allowNull: true },
      createdByUserId: ref(true),
    },
    { sequelize, tableName: 'employee_salary_assignments', modelName: 'EmployeeSalaryAssignment' },
  );

  SalaryHold.init(
    {
      id: pk(),
      employeeId: ref(),
      entityId: ref(),
      fromMonth: { type: DataTypes.CHAR(7), allowNull: false },
      reason: { type: DataTypes.STRING(500), allowNull: false },
      createdByUserId: ref(true),
      releasedAt: { type: DataTypes.DATE(3), allowNull: true },
      releasedByUserId: ref(true),
      releaseReason: { type: DataTypes.STRING(500), allowNull: true },
    },
    { sequelize, tableName: 'salary_holds', modelName: 'SalaryHold', updatedAt: false },
  );

  EmployeePayrollProfile.init(
    {
      employeeId: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true },
      pan: { type: DataTypes.STRING(10), allowNull: true },
      uan: { type: DataTypes.STRING(12), allowNull: true },
      esicNo: { type: DataTypes.STRING(17), allowNull: true },
      pfApplicable: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      esicApplicable: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      ptApplicable: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      bankName: { type: DataTypes.STRING(100), allowNull: true },
      bankAccountEnc: { type: DataTypes.STRING(255), allowNull: true },
      bankAccountHint: { type: DataTypes.STRING(4), allowNull: true },
      ifsc: { type: DataTypes.STRING(11), allowNull: true },
      accountHolder: { type: DataTypes.STRING(150), allowNull: true },
      updatedByUserId: ref(true),
    },
    { sequelize, tableName: 'employee_payroll_profiles', modelName: 'EmployeePayrollProfile', createdAt: false },
  );

  /* Stage 10B (blueprint tables 72–76). */
  PayrollSetting.init(
    {
      id: pk(),
      entityId: ref(),
      periodStartDay: { type: DataTypes.TINYINT.UNSIGNED, allowNull: false, defaultValue: 1 },
      attendanceCutoffDay: { type: DataTypes.TINYINT.UNSIGNED, allowNull: true },
      paymentDay: { type: DataTypes.TINYINT.UNSIGNED, allowNull: true },
      divisorMethod: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'CALENDAR_DAYS' },
      fixedDivisor: { type: DataTypes.TINYINT.UNSIGNED, allowNull: true },
      rounding: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'NONE' },
      effectiveFrom: { type: DataTypes.DATEONLY, allowNull: false },
      effectiveTo: { type: DataTypes.DATEONLY, allowNull: true },
    },
    { sequelize, tableName: 'payroll_settings', modelName: 'PayrollSetting' },
  );

  StatutoryRule.init(
    {
      id: pk(),
      entityId: ref(),
      ruleType: { type: DataTypes.STRING(10), allowNull: false },
      name: { type: DataTypes.STRING(100), allowNull: false },
      employeeRate: decimal('employeeRate', 7, 4, true),
      employerRate: decimal('employerRate', 7, 4, true),
      baseComponentIds: jsonColumn('baseComponentIds'),
      baseCeiling: decimal('baseCeiling', 12, 2, true),
      eligibilityMaxGross: decimal('eligibilityMaxGross', 12, 2, true),
      deductionComponentId: ref(),
      employerComponentId: ref(true),
      effectiveFrom: { type: DataTypes.DATEONLY, allowNull: false },
      effectiveTo: { type: DataTypes.DATEONLY, allowNull: true },
      status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'ACTIVE' },
    },
    { sequelize, tableName: 'statutory_rules', modelName: 'StatutoryRule' },
  );

  StatutorySlab.init(
    {
      id: pk(),
      ruleId: ref(),
      fromAmount: decimal('fromAmount', 12, 2, false),
      toAmount: decimal('toAmount', 12, 2, true),
      amount: decimal('amount', 12, 2, false),
      month: { type: DataTypes.TINYINT.UNSIGNED, allowNull: true },
    },
    { sequelize, tableName: 'statutory_slabs', modelName: 'StatutorySlab', updatedAt: false },
  );

  PayrollPenaltyRule.init(
    {
      id: pk(),
      entityId: ref(),
      employeeId: ref(true),
      penaltyType: { type: DataTypes.STRING(20), allowNull: false },
      method: { type: DataTypes.STRING(20), allowNull: false },
      value: decimal('value', 12, 2, true),
      freeOccurrences: { type: DataTypes.TINYINT.UNSIGNED, allowNull: true },
      afterN: { type: DataTypes.TINYINT.UNSIGNED, allowNull: true },
      effectiveFrom: { type: DataTypes.DATEONLY, allowNull: false },
      effectiveTo: { type: DataTypes.DATEONLY, allowNull: true },
      status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'ACTIVE' },
    },
    { sequelize, tableName: 'payroll_penalty_rules', modelName: 'PayrollPenaltyRule' },
  );

  PayrollAdjustmentType.init(
    {
      id: pk(),
      entityId: ref(),
      code: { type: DataTypes.STRING(20), allowNull: false },
      name: { type: DataTypes.STRING(100), allowNull: false },
      kind: { type: DataTypes.STRING(10), allowNull: false },
      componentId: ref(true),
      reasonRequired: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
      status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'ACTIVE' },
    },
    { sequelize, tableName: 'payroll_adjustment_types', modelName: 'PayrollAdjustmentType' },
  );

  /* Stage 10C (blueprint tables 77–79). */
  PayrollRun.init(
    {
      id: pk(),
      entityId: ref(),
      periodMonth: { type: DataTypes.CHAR(7), allowNull: false },
      fromDate: { type: DataTypes.DATEONLY, allowNull: false },
      toDate: { type: DataTypes.DATEONLY, allowNull: false },
      status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'DRAFT' },
      calculatedAt: { type: DataTypes.DATE(3), allowNull: true },
      approvedByUserId: ref(true),
      approvedAt: { type: DataTypes.DATE(3), allowNull: true },
      lockedByUserId: ref(true),
      lockedAt: { type: DataTypes.DATE(3), allowNull: true },
      reopenReason: { type: DataTypes.STRING(500), allowNull: true },
      reopenedByUserId: ref(true),
      reopenedAt: { type: DataTypes.DATE(3), allowNull: true },
      rowVersion: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0 },
    },
    { sequelize, tableName: 'payroll_runs', modelName: 'PayrollRun' },
  );

  PayrollEmployee.init(
    {
      id: pk(),
      runId: ref(),
      employeeId: ref(),
      salaryAssignmentId: ref(true),
      periodDays: decimal('periodDays', 6, 2, false),
      payableDays: decimal('payableDays', 6, 2, false),
      lopDays: decimal('lopDays', 6, 2, false),
      gross: decimal('gross', 12, 2, false),
      totalDeductions: decimal('totalDeductions', 12, 2, false),
      employerContributions: decimal('employerContributions', 12, 2, false),
      netPay: decimal('netPay', 12, 2, false),
      onHold: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      exceptionsJson: jsonColumn('exceptionsJson'),
      snapshotJson: jsonColumn('snapshotJson', { allowNull: false }),
      calculatedAt: { type: DataTypes.DATE(3), allowNull: false },
    },
    { sequelize, tableName: 'payroll_employees', modelName: 'PayrollEmployee', timestamps: false },
  );

  PayrollLine.init(
    {
      id: pk(),
      payrollEmployeeId: ref(),
      componentId: ref(true),
      lineType: { type: DataTypes.STRING(10), allowNull: false },
      sourceType: { type: DataTypes.STRING(20), allowNull: false },
      sourceRef: { type: DataTypes.STRING(64), allowNull: false },
      label: { type: DataTypes.STRING(150), allowNull: false },
      amount: decimal('amount', 12, 2, false),
      basisJson: jsonColumn('basisJson'),
    },
    { sequelize, tableName: 'payroll_lines', modelName: 'PayrollLine', timestamps: false },
  );

  /* Stage 10D (blueprint tables 80–83). */
  EmployeePenalty.init(
    {
      id: pk(),
      employeeId: ref(),
      entityId: ref(),
      penaltyDate: { type: DataTypes.DATEONLY, allowNull: false },
      category: { type: DataTypes.STRING(50), allowNull: false },
      amount: decimal('amount', 12, 2, false),
      reason: { type: DataTypes.STRING(500), allowNull: false },
      policyBasis: { type: DataTypes.STRING(500), allowNull: false },
      status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'PROPOSED' },
      proposedByUserId: ref(),
      decidedByUserId: ref(true),
      decidedAt: { type: DataTypes.DATE(3), allowNull: true },
      decisionRemark: { type: DataTypes.STRING(500), allowNull: true },
      reversesPenaltyId: ref(true),
      previousAmount: decimal('previousAmount', 12, 2, true),
      chargedRunId: ref(true),
    },
    { sequelize, tableName: 'employee_penalties', modelName: 'EmployeePenalty' },
  );

  EmployeePenaltyAttachment.init(
    {
      id: pk(),
      penaltyId: ref(),
      uploadedByUserId: ref(),
      storageKey: { type: DataTypes.STRING(64), allowNull: false },
      originalName: { type: DataTypes.STRING(255), allowNull: false },
      mimeType: { type: DataTypes.STRING(100), allowNull: false },
      byteSize: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
      checksum: { type: DataTypes.CHAR(64), allowNull: false },
      deletedAt: { type: DataTypes.DATE(3), allowNull: true },
      deletedByUserId: ref(true),
    },
    { sequelize, tableName: 'employee_penalty_attachments', modelName: 'EmployeePenaltyAttachment', updatedAt: false },
  );

  PayrollAdjustment.init(
    {
      id: pk(),
      employeeId: ref(),
      entityId: ref(),
      periodMonth: { type: DataTypes.CHAR(7), allowNull: false },
      adjustmentTypeId: ref(),
      amount: decimal('amount', 12, 2, false),
      explanation: { type: DataTypes.STRING(500), allowNull: true },
      status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'PENDING' },
      createdByUserId: ref(),
      approvedByUserId: ref(true),
      approvedAt: { type: DataTypes.DATE(3), allowNull: true },
      chargedRunId: ref(true),
    },
    { sequelize, tableName: 'payroll_adjustments', modelName: 'PayrollAdjustment' },
  );

  EmployeeLoan.init(
    {
      id: pk(),
      employeeId: ref(),
      entityId: ref(),
      loanType: { type: DataTypes.STRING(10), allowNull: false },
      principal: decimal('principal', 12, 2, false),
      instalment: decimal('instalment', 12, 2, false),
      startMonth: { type: DataTypes.CHAR(7), allowNull: false },
      status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'PENDING' },
      reason: { type: DataTypes.STRING(500), allowNull: false },
      approvedByUserId: ref(true),
      approvedAt: { type: DataTypes.DATE(3), allowNull: true },
      createdByUserId: ref(),
    },
    { sequelize, tableName: 'employee_loans', modelName: 'EmployeeLoan' },
  );

  /* Stage 10F (blueprint tables 84, 85). */
  Payslip.init(
    {
      id: pk(),
      payrollEmployeeId: ref(),
      version: { type: DataTypes.SMALLINT.UNSIGNED, allowNull: false },
      status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'PUBLISHED' },
      storageKey: { type: DataTypes.STRING(64), allowNull: false },
      publishedByUserId: ref(),
      publishedAt: { type: DataTypes.DATE(3), allowNull: false },
      withdrawnByUserId: ref(true),
      withdrawnAt: { type: DataTypes.DATE(3), allowNull: true },
      withdrawReason: { type: DataTypes.STRING(500), allowNull: true },
    },
    { sequelize, tableName: 'payslips', modelName: 'Payslip', timestamps: false },
  );

  SalaryPayment.init(
    {
      id: pk(),
      payrollEmployeeId: ref(),
      status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'PENDING' },
      paidAmount: decimal('paidAmount', 12, 2, true),
      paidOn: { type: DataTypes.DATEONLY, allowNull: true },
      reference: { type: DataTypes.STRING(100), allowNull: true },
      remarks: { type: DataTypes.STRING(500), allowNull: true },
      updatedByUserId: ref(),
    },
    { sequelize, tableName: 'salary_payments', modelName: 'SalaryPayment', createdAt: false },
  );

  /* Stage 10G (blueprint tables 86–89). */
  PayrollQuery.init(
    {
      id: pk(),
      employeeId: ref(),
      entityId: ref(),
      payrollEmployeeId: ref(),
      payrollLineId: ref(true),
      issueType: { type: DataTypes.STRING(20), allowNull: false },
      description: { type: DataTypes.STRING(2000), allowNull: false },
      status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'OPEN' },
      response: { type: DataTypes.STRING(2000), allowNull: true },
      adjustmentId: ref(true),
      respondedByUserId: ref(true),
      respondedAt: { type: DataTypes.DATE(3), allowNull: true },
    },
    { sequelize, tableName: 'payroll_queries', modelName: 'PayrollQuery' },
  );

  PayrollQueryAttachment.init(
    {
      id: pk(),
      queryId: ref(),
      uploadedByUserId: ref(),
      storageKey: { type: DataTypes.STRING(64), allowNull: false },
      originalName: { type: DataTypes.STRING(255), allowNull: false },
      mimeType: { type: DataTypes.STRING(100), allowNull: false },
      byteSize: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
      checksum: { type: DataTypes.CHAR(64), allowNull: false },
      deletedAt: { type: DataTypes.DATE(3), allowNull: true },
      deletedByUserId: ref(true),
    },
    { sequelize, tableName: 'payroll_query_attachments', modelName: 'PayrollQueryAttachment', updatedAt: false },
  );

  BankPaymentExport.init(
    {
      id: pk(),
      entityId: ref(),
      runId: ref(),
      format: { type: DataTypes.STRING(10), allowNull: false },
      employeeCount: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
      totalAmount: decimal('totalAmount', 12, 2, false),
      checksum: { type: DataTypes.CHAR(64), allowNull: false },
      createdByUserId: ref(),
      status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'GENERATED' },
    },
    { sequelize, tableName: 'bank_payment_exports', modelName: 'BankPaymentExport', updatedAt: false },
  );

  FinalSettlement.init(
    {
      id: pk(),
      employeeId: ref(),
      entityId: ref(),
      exitDate: { type: DataTypes.DATEONLY, allowNull: false },
      status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'DRAFT' },
      salaryDue: decimal('salaryDue', 12, 2, false),
      leaveEncashmentDays: decimal('leaveEncashmentDays', 6, 2, false),
      leaveEncashmentAmount: decimal('leaveEncashmentAmount', 12, 2, false),
      loanRecovery: decimal('loanRecovery', 12, 2, false),
      otherEarnings: decimal('otherEarnings', 12, 2, false),
      otherDeductions: decimal('otherDeductions', 12, 2, false),
      netAmount: decimal('netAmount', 12, 2, false),
      linesJson: jsonColumn('linesJson', { allowNull: false }),
      reason: { type: DataTypes.STRING(500), allowNull: false },
      createdByUserId: ref(),
      approvedByUserId: ref(true),
      approvedAt: { type: DataTypes.DATE(3), allowNull: true },
      paidOn: { type: DataTypes.DATEONLY, allowNull: true },
    },
    { sequelize, tableName: 'final_settlements', modelName: 'FinalSettlement' },
  );
}
