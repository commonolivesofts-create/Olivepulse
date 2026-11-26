import { DataTypes, Model } from 'sequelize';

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
}
