import { DataTypes, Model } from 'sequelize';

export const PROJECT_STATUSES = ['PLANNED', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'CANCELLED'];
export const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
export const MEMBER_ROLES = ['LEAD', 'MEMBER'];

export class Project extends Model {}
export class ProjectMember extends Model {}

/** @param {import('sequelize').Sequelize} sequelize */
export function initProjectModels(sequelize) {
  Project.init(
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      projectCode: { type: DataTypes.STRING(30), allowNull: false },
      name: { type: DataTypes.STRING(150), allowNull: false },
      description: { type: DataTypes.TEXT, allowNull: true },
      ownerEmployeeId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'PLANNED' },
      priority: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'MEDIUM' },
      plannedStartOn: { type: DataTypes.DATEONLY, allowNull: true },
      dueOn: { type: DataTypes.DATEONLY, allowNull: true },
      archivedAt: { type: DataTypes.DATE(3), allowNull: true },
      // Sub-projects (D-98): the parent's id, one level only.
      parentProjectId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
    },
    { sequelize, tableName: 'projects', modelName: 'Project' },
  );

  ProjectMember.init(
    {
      projectId: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true },
      employeeId: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true },
      memberRole: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'MEMBER' },
      joinedAt: { type: DataTypes.DATE(3), allowNull: false, defaultValue: DataTypes.NOW },
    },
    { sequelize, tableName: 'project_members', modelName: 'ProjectMember', timestamps: false },
  );
}
