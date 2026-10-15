import { DataTypes, Model } from 'sequelize';

export const EMPLOYEE_STATUSES = ['ACTIVE', 'INACTIVE'];
export const DAILY_REQUIREMENT_OVERRIDES = ['INHERIT', 'REQUIRED', 'EXEMPT'];

export class Employee extends Model {}

/** @param {import('sequelize').Sequelize} sequelize */
export function initEmployee(sequelize) {
  Employee.init(
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      employeeCode: { type: DataTypes.STRING(30), allowNull: false },
      firstName: { type: DataTypes.STRING(100), allowNull: false },
      lastName: { type: DataTypes.STRING(100), allowNull: false },
      displayName: { type: DataTypes.STRING(150), allowNull: false },
      phone: { type: DataTypes.STRING(30), allowNull: true },
      jobTitle: { type: DataTypes.STRING(150), allowNull: true },
      hiredOn: { type: DataTypes.DATEONLY, allowNull: true },
      status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'ACTIVE' },
      managerEmployeeId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
      dailyRequirementOverride: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'INHERIT' },
    },
    { sequelize, tableName: 'employees', modelName: 'Employee' },
  );
}
