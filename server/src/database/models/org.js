import { DataTypes, Model } from 'sequelize';

export class OrgLocation extends Model {}
export class Department extends Model {}
export class Designation extends Model {}
export class EmployeeType extends Model {}
export class Grade extends Model {}
export class CostCenter extends Model {}
export class EmploymentStatus extends Model {}
export class DocumentType extends Model {}
export class EmployeePersonalProfile extends Model {}
export class EmployeeEmploymentRecord extends Model {}
export class EmployeeDocument extends Model {}
export class GroupProfile extends Model {}
export class EntityStatutoryProfile extends Model {}
export class EntityFinancialYear extends Model {}

export const CHANGE_KINDS = ['JOINING', 'CONFIRMATION', 'PROMOTION', 'DEMOTION', 'TRANSFER', 'CHANGE', 'SEPARATION'];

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

  /* Stage 11B (blueprint tables 98, 99). */
  const text = (n) => ({ type: DataTypes.STRING(n), allowNull: true });
  EmployeePersonalProfile.init(
    {
      employeeId: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true },
      dateOfBirth: { type: DataTypes.DATEONLY, allowNull: true },
      gender: text(20),
      personalEmail: text(254),
      personalPhone: text(30),
      address: text(500),
      emergencyName: text(150),
      emergencyRelation: text(50),
      emergencyPhone: text(30),
      updatedByUserId: ref(true),
    },
    { sequelize, tableName: 'employee_personal_profiles', modelName: 'EmployeePersonalProfile', createdAt: false },
  );
  EmployeeEmploymentRecord.init(
    {
      id: pk(),
      employeeId: ref(),
      entityId: ref(),
      effectiveFrom: { type: DataTypes.DATEONLY, allowNull: false },
      effectiveTo: { type: DataTypes.DATEONLY, allowNull: true },
      changeType: { type: DataTypes.STRING(20), allowNull: false },
      locationId: ref(true),
      departmentId: ref(true),
      designationId: ref(true),
      employeeTypeId: ref(true),
      gradeId: ref(true),
      costCenterId: ref(true),
      employmentStatusId: ref(),
      probationEnd: { type: DataTypes.DATEONLY, allowNull: true },
      noticeDays: { type: DataTypes.SMALLINT.UNSIGNED, allowNull: true },
      relievingDate: { type: DataTypes.DATEONLY, allowNull: true },
      reason: { type: DataTypes.STRING(500), allowNull: false },
      createdByUserId: ref(true),
    },
    { sequelize, tableName: 'employee_employment_records', modelName: 'EmployeeEmploymentRecord', updatedAt: false },
  );

  /* Stage 11C (blueprint table 100). */
  EmployeeDocument.init(
    {
      id: pk(),
      employeeId: ref(),
      documentTypeId: ref(),
      title: text(150),
      issueDate: { type: DataTypes.DATEONLY, allowNull: true },
      expiryDate: { type: DataTypes.DATEONLY, allowNull: true },
      visibility: { type: DataTypes.STRING(10), allowNull: false },
      reviewStatus: { type: DataTypes.STRING(10), allowNull: false },
      replacesDocumentId: ref(true),
      storageKey: { type: DataTypes.STRING(100), allowNull: false },
      originalName: { type: DataTypes.STRING(255), allowNull: false },
      mimeType: { type: DataTypes.STRING(100), allowNull: false },
      byteSize: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
      checksum: { type: DataTypes.CHAR(64), allowNull: false },
      uploadedByUserId: ref(),
      deletedAt: { type: DataTypes.DATE(3), allowNull: true },
      deletedByUserId: ref(true),
    },
    { sequelize, tableName: 'employee_documents', modelName: 'EmployeeDocument', updatedAt: false },
  );

  /* Stage 11D (blueprint tables 101–103). */
  GroupProfile.init(
    {
      id: pk(),
      code: { type: DataTypes.STRING(20), allowNull: false },
      name: { type: DataTypes.STRING(150), allowNull: false },
      address: text(500),
      email: text(254),
      phone: text(30),
      status: status(),
      updatedByUserId: ref(true),
    },
    { sequelize, tableName: 'group_profile', modelName: 'GroupProfile', createdAt: false },
  );
  EntityStatutoryProfile.init(
    {
      entityId: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true },
      legalName: text(200),
      registeredAddress: text(500),
      jurisdiction: text(100),
      registrationNo: text(50),
      pan: text(10),
      tan: text(10),
      gstin: text(15),
      pfCode: text(30),
      esiCode: text(30),
      ptRegistration: text(30),
      updatedByUserId: ref(true),
    },
    { sequelize, tableName: 'entity_statutory_profiles', modelName: 'EntityStatutoryProfile', createdAt: false },
  );
  EntityFinancialYear.init(
    {
      id: pk(),
      entityId: ref(),
      startMonth: { type: DataTypes.TINYINT.UNSIGNED, allowNull: false },
      effectiveFrom: { type: DataTypes.DATEONLY, allowNull: false },
      createdByUserId: ref(true),
    },
    { sequelize, tableName: 'entity_financial_years', modelName: 'EntityFinancialYear', updatedAt: false },
  );
}
