import { DataTypes, Model } from 'sequelize';
import { jsonColumn } from './jsonColumn.js';

/**
 * The events that create notifications (spec 5.2, decisions D-58 … D-63) with their default settings.
 * Seeded into notification_rules; the Admin can switch each on or off and change its timing.
 */
export const NOTIFICATION_EVENTS = [
  { eventCode: 'TASK_ASSIGNED', enabled: true },
  { eventCode: 'TASK_COMPLETED', enabled: true },
  { eventCode: 'TASK_REOPENED', enabled: true },
  { eventCode: 'TASK_COMMENTED', enabled: true },
  { eventCode: 'TASK_DUE_SOON', enabled: true, leadMinutes: 1440 },
  { eventCode: 'TASK_OVERDUE', enabled: true, channelConfig: { notifyManager: false } },
  { eventCode: 'DAILY_REPORT_MISSING', enabled: true },
  // D-5: escalation to the manager is off until the Admin turns it on.
  { eventCode: 'DAILY_REPORT_ESCALATION', enabled: false, escalationMinutes: 1440 },
];
export const EVENT_CODES = NOTIFICATION_EVENTS.map((e) => e.eventCode);
export const JOB_STATUSES = ['RUNNING', 'SUCCEEDED', 'FAILED'];

export class NotificationRule extends Model {}
export class Notification extends Model {}
export class NotificationOutbox extends Model {}
export class JobExecution extends Model {}

/** @param {import('sequelize').Sequelize} sequelize */
export function initNotificationModels(sequelize) {
  const id = { type: DataTypes.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true };

  NotificationRule.init(
    {
      id,
      eventCode: { type: DataTypes.STRING(50), allowNull: false },
      enabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
      leadMinutes: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
      graceMinutes: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
      escalationMinutes: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
      channelConfigJson: jsonColumn('channelConfigJson'),
    },
    { sequelize, tableName: 'notification_rules', modelName: 'NotificationRule' },
  );

  Notification.init(
    {
      id,
      recipientUserId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      eventCode: { type: DataTypes.STRING(50), allowNull: false },
      entityType: { type: DataTypes.STRING(30), allowNull: true },
      entityId: { type: DataTypes.STRING(64), allowNull: true },
      title: { type: DataTypes.STRING(200), allowNull: false },
      body: { type: DataTypes.STRING(1000), allowNull: true },
      readAt: { type: DataTypes.DATE(3), allowNull: true },
      idempotencyKey: { type: DataTypes.STRING(191), allowNull: false },
    },
    { sequelize, tableName: 'notifications', modelName: 'Notification', updatedAt: false },
  );

  NotificationOutbox.init(
    {
      id,
      eventType: { type: DataTypes.STRING(50), allowNull: false },
      aggregateType: { type: DataTypes.STRING(30), allowNull: false },
      aggregateId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      eventPayloadJson: jsonColumn('eventPayloadJson', { allowNull: false }),
      eventKey: { type: DataTypes.STRING(191), allowNull: false },
      availableAt: { type: DataTypes.DATE(3), allowNull: false, defaultValue: DataTypes.NOW },
      dispatchedAt: { type: DataTypes.DATE(3), allowNull: true },
    },
    { sequelize, tableName: 'notification_outbox', modelName: 'NotificationOutbox', updatedAt: false },
  );

  JobExecution.init(
    {
      id,
      jobCode: { type: DataTypes.STRING(50), allowNull: false },
      logicalKey: { type: DataTypes.STRING(191), allowNull: false },
      scheduledFor: { type: DataTypes.DATE(3), allowNull: false },
      startedAt: { type: DataTypes.DATE(3), allowNull: true },
      finishedAt: { type: DataTypes.DATE(3), allowNull: true },
      status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'RUNNING' },
      detailJson: jsonColumn('detailJson'),
    },
    { sequelize, tableName: 'job_executions', modelName: 'JobExecution', updatedAt: false },
  );
}
