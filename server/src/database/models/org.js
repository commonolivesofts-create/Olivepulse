import { DataTypes, Model } from 'sequelize';

export class OrgLocation extends Model {}
export class Department extends Model {}
export class Designation extends Model {}
export class EmployeeType extends Model {}
export class Grade extends Model {}
export class CostCenter extends Model {}
export class EmploymentStatus extends Model {}
export class DocumentType extends Model {}

const pk = () => ({ type: DataTypes.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true });
const ref = (allowNull = false) => ({ type: DataTypes.BIGINT.UNSIGNED, allowNull });
const status = () => ({ type: DataTypes.STRING(20), allowNull: false, defaultValue: 'ACTIVE' });
const coded = (extra = {}) => ({
  id: pk(),
  entityId: ref(),
  code: { type: DataTypes.STRING(20), allowNull: false },
  name: { type: DataTypes.STRING(100), allowNull: false },
  ...extra,
  status: status(),
});

/** Stage 11A models (blueprint tables 90–97). */
/** @param {import('sequelize').Sequelize} sequelize */
export function initOrgModels(sequelize) {
  OrgLocation.init(coded({ address: { type: DataTypes.STRING(500), allowNull: true } }), {
    sequelize,
    tableName: 'org_locations',
    modelName: 'OrgLocation',
  });
  Department.init(coded({ parentDepartmentId: ref(true), managerEmployeeId: ref(true) }), {
    sequelize,
    tableName: 'departments',
    modelName: 'Department',
  });
  Designation.init(coded({ departmentId: ref(true) }), {
    sequelize,
    tableName: 'designations',
    modelName: 'Designation',
  });
  EmployeeType.init(coded(), { sequelize, tableName: 'employee_types', modelName: 'EmployeeType' });
  Grade.init(coded({ description: { type: DataTypes.STRING(500), allowNull: true } }), {
    sequelize,
    tableName: 'grades',
    modelName: 'Grade',
  });
  CostCenter.init(coded(), { sequelize, tableName: 'cost_centers', modelName: 'CostCenter' });
  EmploymentStatus.init(
    {
      id: pk(),
      code: { type: DataTypes.STRING(20), allowNull: false },
      label: { type: DataTypes.STRING(100), allowNull: false },
      countsAsActive: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
      isSystem: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      status: status(),
    },
    { sequelize, tableName: 'employment_statuses', modelName: 'EmploymentStatus' },
  );
  DocumentType.init(
    {
      id: pk(),
      code: { type: DataTypes.STRING(20), allowNull: false },
      name: { type: DataTypes.STRING(100), allowNull: false },
      hrOnly: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
      required: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      hasExpiry: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      employeeCanUpload: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      status: status(),
    },
    { sequelize, tableName: 'document_types', modelName: 'DocumentType' },
  );
}
