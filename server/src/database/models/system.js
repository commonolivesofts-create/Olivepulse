import { DataTypes, Model } from 'sequelize';
import { jsonColumn } from './jsonColumn.js';

export class AuditLog extends Model {}
export class SystemSetting extends Model {}

/** @param {import('sequelize').Sequelize} sequelize */
export function initSystemModels(sequelize) {
  AuditLog.init(
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      actorUserId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
      action: { type: DataTypes.STRING(80), allowNull: false },
      resourceType: { type: DataTypes.STRING(50), allowNull: false },
      resourceId: { type: DataTypes.STRING(64), allowNull: true },
      oldValueJson: jsonColumn('oldValueJson'),
      newValueJson: jsonColumn('newValueJson'),
      reason: { type: DataTypes.STRING(500), allowNull: true },
      requestId: { type: DataTypes.STRING(64), allowNull: true },
    },
    { sequelize, tableName: 'audit_logs', modelName: 'AuditLog', updatedAt: false },
  );

  SystemSetting.init(
    {
      settingKey: { type: DataTypes.STRING(100), primaryKey: true },
      valueJson: jsonColumn('valueJson', { allowNull: false }),
      changedByUserId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
    },
    { sequelize, tableName: 'system_settings', modelName: 'SystemSetting', createdAt: false },
  );
}
