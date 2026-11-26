import { QueryTypes } from 'sequelize';
import { sequelize, NotificationRule } from '../database/models/index.js';

/**
 * Creates one in-app notification unless one with the same idempotency key already exists (AC-07, AC-09).
 * Uses INSERT … ON DUPLICATE KEY UPDATE rather than INSERT IGNORE, so other errors are not hidden.
 * @returns {Promise<boolean>} true when a new notification was created
 */
export async function notifyOnce({ recipientUserId, eventCode, entityType, entityId, title, body, key }) {
  const [, affected] = await sequelize.query(
    `INSERT INTO notifications (recipient_user_id, event_code, entity_type, entity_id, title, body, idempotency_key)
     VALUES (?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE id = id`,
    {
      replacements: [
        recipientUserId,
        eventCode,
        entityType ?? null,
        entityId == null ? null : String(entityId),
        title.slice(0, 200),
        body ? body.slice(0, 1000) : null,
        key,
      ],
      type: QueryTypes.INSERT,
    },
  );
  return affected === 1;
}

/** All rules by event code: { enabled, leadMinutes, escalationMinutes, channelConfig }. */
export async function getRules() {
  const rows = await NotificationRule.findAll();
  return new Map(
    rows.map((row) => [
      row.eventCode,
      {
        enabled: Boolean(row.enabled),
        leadMinutes: row.leadMinutes,
        escalationMinutes: row.escalationMinutes,
        channelConfig: row.channelConfigJson ?? {},
      },
    ]),
  );
}

/** Where a notification leads in the app (safe, relative links only — NOT-002). */
export function notificationLink(entityType, entityId) {
  switch (entityType) {
    case 'task':
      return `/tasks/${entityId}`;
    case 'project':
      return `/projects/${entityId}`;
    case 'daily_report_day':
      return `/daily-updates/day/${entityId}`;
    case 'employee_days':
      return `/daily-updates/people/${entityId}`;
    case 'email_settings':
      return '/admin/email';
    case 'hr_request':
      return `/hrms/requests/${entityId}`;
    default:
      return null;
  }
}
