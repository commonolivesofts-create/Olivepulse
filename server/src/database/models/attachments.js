import { DataTypes, Model } from 'sequelize';

/** Files on tasks and daily reports (decisions D-103 … D-111; blueprint tables 20 and 37). */
export class TaskAttachment extends Model {}
export class DailyReportAttachment extends Model {}

/** @param {import('sequelize').Sequelize} sequelize */
export function initAttachmentModels(sequelize) {
  const columns = (parentKey) => ({
    id: { type: DataTypes.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
    [parentKey]: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
    uploadedByUserId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
    storageKey: { type: DataTypes.STRING(64), allowNull: false },
    originalName: { type: DataTypes.STRING(200), allowNull: false },
    mimeType: { type: DataTypes.STRING(100), allowNull: false },
    byteSize: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    checksum: { type: DataTypes.CHAR(64), allowNull: false },
    // A removed file is hidden at once (deleted_at); the service handles it, not Sequelize's "paranoid" mode.
    deletedAt: { type: DataTypes.DATE(3), allowNull: true },
    deletedByUserId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
  });

  TaskAttachment.init(columns('taskId'), {
    sequelize,
    tableName: 'task_attachments',
    modelName: 'TaskAttachment',
    updatedAt: false,
  });
  DailyReportAttachment.init(columns('dailyReportId'), {
    sequelize,
    tableName: 'daily_report_attachments',
    modelName: 'DailyReportAttachment',
    updatedAt: false,
  });
}
