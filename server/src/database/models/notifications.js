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
  // D-102: someone made you a Lead of a project or a new sub-project.
  { eventCode: 'PROJECT_LEAD_ASSIGNED', enabled: true },
  // D-126, D-131: approval of tasks created by Employees.
  { eventCode: 'TASK_APPROVAL_REQUESTED', enabled: true },
  { eventCode: 'TASK_APPROVED', enabled: true },
  { eventCode: 'TASK_REJECTED', enabled: true },
  { eventCode: 'TASK_APPROVAL_REMINDER', enabled: true },
  // Stage 13A (rows 36, 188): HRMS requests and documents, in-app and email by default.
  { eventCode: 'HR_REQUEST_WAITING', enabled: true, channelConfig: { inApp: true, email: true } },
  { eventCode: 'HR_REQUEST_DECIDED', enabled: true, channelConfig: { inApp: true, email: true } },
  {
    eventCode: 'HR_REQUEST_REMINDER',
    enabled: true,
    escalationMinutes: 1440,
    channelConfig: { inApp: true, email: true },
  },
  { eventCode: 'DOCUMENT_REVIEW_WAITING', enabled: true, channelConfig: { inApp: true, email: true } },
  { eventCode: 'DOCUMENT_EXPIRING', enabled: true, leadMinutes: 43200, channelConfig: { inApp: true, email: true } },
  // Stage 13B (row 191): an operational alert opened.
  { eventCode: 'OPERATIONAL_ALERT', enabled: true, channelConfig: { inApp: true, email: true } },
];
/** The HRMS events added in Stage 13A (seeded by their own seeder on databases that already have the others). */
export const HRMS_NOTIFICATION_EVENTS = NOTIFICATION_EVENTS.filter((e) =>
  [
    'HR_REQUEST_WAITING',
    'HR_REQUEST_DECIDED',
    'HR_REQUEST_REMINDER',
    'DOCUMENT_REVIEW_WAITING',
    'DOCUMENT_EXPIRING',
  ].includes(e.eventCode),
);
export const EVENT_CODES = NOTIFICATION_EVENTS.map((e) => e.eventCode);
export const JOB_STATUSES = ['RUNNING', 'SUCCEEDED', 'FAILED'];

export class NotificationRule extends Model {}
export class Notification extends Model {}
export class NotificationOutbox extends Model {}
export class JobExecution extends Model {}
export class EmailSettings extends Model {}
export class NotificationDelivery extends Model {}
export class NotificationPreference extends Model {}

export const DELIVERY_STATUSES = ['SENDING', 'SENT', 'FAILED', 'GAVE_UP', 'SKIPPED'];
export const TLS_MODES = ['STARTTLS', 'TLS', 'NONE'];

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

  EmailSettings.init(
    {
      id,
      provider: { type: DataTypes.STRING(30), allowNull: false, defaultValue: 'SMTP' },
      fromName: { type: DataTypes.STRING(100), allowNull: false },
      fromAddress: { type: DataTypes.STRING(254), allowNull: false },
      host: { type: DataTypes.STRING(255), allowNull: false },
      port: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
      username: { type: DataTypes.STRING(255), allowNull: true },
      encryptedSecretRef: { type: DataTypes.TEXT, allowNull: true },
      tlsMode: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'STARTTLS' },
      active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    },
    { sequelize, tableName: 'email_settings', modelName: 'EmailSettings' },
  );

  NotificationDelivery.init(
    {
      id,
      notificationId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      channel: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'EMAIL' },
      attemptNo: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
      status: { type: DataTypes.STRING(20), allowNull: false },
      errorCode: { type: DataTypes.STRING(100), allowNull: true },
      sentAt: { type: DataTypes.DATE(3), allowNull: true },
      attemptedAt: { type: DataTypes.DATE(3), allowNull: false, defaultValue: DataTypes.NOW },
    },
    { sequelize, tableName: 'notification_deliveries', modelName: 'NotificationDelivery', timestamps: false },
  );

  NotificationPreference.init(
    {
      userId: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true },
      eventCode: { type: DataTypes.STRING(50), primaryKey: true },
      emailEnabled: { type: DataTypes.BOOLEAN, allowNull: false },
    },
    { sequelize, tableName: 'notification_preferences', modelName: 'NotificationPreference', createdAt: false },
  );
}
