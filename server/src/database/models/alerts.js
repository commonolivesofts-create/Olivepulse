import { DataTypes, Model } from 'sequelize';
import { jsonColumn } from './jsonColumn.js';

export class OperationalAlert extends Model {}

export const ALERT_TYPES = [
  'COLLECTOR_OFFLINE',
  'UPLOAD_FAILED',
  'RECOVERY_FAILED',
  'APPROVAL_BACKLOG',
  'ATTENDANCE_NOT_LOCKED',
  'PAYROLL_NOT_LOCKED',
];

/** Stage 13B model (blueprint table 110). */
/** @param {import('sequelize').Sequelize} sequelize */
export function initAlertModels(sequelize) {
  OperationalAlert.init(
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      alertType: { type: DataTypes.STRING(30), allowNull: false },
      entityId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
      subjectKey: { type: DataTypes.STRING(100), allowNull: false },
      severity: { type: DataTypes.STRING(10), allowNull: false },
      status: { type: DataTypes.STRING(10), allowNull: false, defaultValue: 'OPEN' },
      title: { type: DataTypes.STRING(200), allowNull: false },
      detailsJson: jsonColumn('detailsJson'),
      firstSeenAt: { type: DataTypes.DATE(3), allowNull: false },
      lastSeenAt: { type: DataTypes.DATE(3), allowNull: false },
      resolvedAt: { type: DataTypes.DATE(3), allowNull: true },
      acknowledgedByUserId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
      acknowledgedAt: { type: DataTypes.DATE(3), allowNull: true },
      openKey: { type: DataTypes.STRING(140), allowNull: true },
    },
    { sequelize, tableName: 'operational_alerts', modelName: 'OperationalAlert', timestamps: false },
  );
}
