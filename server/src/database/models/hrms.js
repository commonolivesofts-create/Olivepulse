import { DataTypes, Model } from 'sequelize';

export const ENTITY_TYPES = ['SCHOOL', 'COMPANY', 'OTHER'];
export const ENTITY_STATUSES = ['ACTIVE', 'INACTIVE'];

export class Entity extends Model {}
export class EmployeeEntityAssignment extends Model {}
export class EmployeeModuleAccess extends Model {}

/** Stage 7A models (blueprint tables 38–40). */
/** @param {import('sequelize').Sequelize} sequelize */
export function initHrmsModels(sequelize) {
  Entity.init(
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      code: { type: DataTypes.STRING(20), allowNull: false },
      name: { type: DataTypes.STRING(150), allowNull: false },
      entityType: { type: DataTypes.STRING(20), allowNull: false },
      timezone: { type: DataTypes.STRING(64), allowNull: false },
      address: { type: DataTypes.STRING(500), allowNull: true },
      email: { type: DataTypes.STRING(254), allowNull: true },
      phone: { type: DataTypes.STRING(30), allowNull: true },
      logoStorageKey: { type: DataTypes.STRING(64), allowNull: true },
      status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'ACTIVE' },
    },
    { sequelize, tableName: 'entities', modelName: 'Entity' },
  );

  EmployeeEntityAssignment.init(
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      employeeId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      entityId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      isPrimary: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      effectiveFrom: { type: DataTypes.DATEONLY, allowNull: false },
      effectiveTo: { type: DataTypes.DATEONLY, allowNull: true },
      createdByUserId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
    },
    { sequelize, tableName: 'employee_entity_assignments', modelName: 'EmployeeEntityAssignment' },
  );

  EmployeeModuleAccess.init(
    {
      employeeId: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true },
      tasksEnabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
      hrmsEnabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      effectiveFrom: { type: DataTypes.DATEONLY, allowNull: false },
      updatedByUserId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
    },
    { sequelize, tableName: 'employee_module_access', modelName: 'EmployeeModuleAccess' },
  );
}
