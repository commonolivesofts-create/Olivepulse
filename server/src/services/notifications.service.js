import { QueryTypes } from 'sequelize';
import { sequelize, NotificationRule } from '../database/models/index.js';
import { getSelfAndDescendantIds } from './scope.service.js';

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
    case 'employee_documents':
      return `/employees/${entityId}`;
    case 'my_documents':
      return '/me/profile';
    case 'operational_alert':
      return '/hrms/alerts';
    default:
      return null;
  }
}

/** Whether a notification rule is switched on (an unknown rule counts as on, so nothing is lost silently). */
export async function isRuleEnabled(eventCode) {
  const rule = await NotificationRule.findOne({ where: { eventCode } });
  return rule ? Boolean(rule.enabled) : true;
}

/** A rule's timings: { enabled, leadMinutes, escalationMinutes }. */
export async function ruleTimings(eventCode) {
  const rule = await NotificationRule.findOne({ where: { eventCode } });
  return {
    enabled: rule ? Boolean(rule.enabled) : true,
    leadMinutes: rule?.leadMinutes ?? null,
    escalationMinutes: rule?.escalationMinutes ?? null,
  };
}

/**
 * The active users who hold a permission (by their role) and may use it for the given employee (Stage 13): Admins
 * and roles with company-wide data, or a Manager with the employee in their team. HRMS permissions count only when
 * HRMS is on for that person (Admins always). `employeeId` null = anyone with the permission.
 */
export async function usersWithPermission(permissionKey, employeeId = null) {
  const [resource, action] = permissionKey.split('.');
  const rows = await sequelize.query(
    `SELECT DISTINCT u.id AS userId, u.employee_id AS employeeId, r.code AS roleCode, r.data_scope AS dataScope
       FROM users u
       JOIN employees e ON e.id = u.employee_id AND e.status = 'ACTIVE'
       JOIN user_roles ur ON ur.user_id = u.id
       JOIN roles r ON r.id = ur.role_id
       JOIN role_permissions rp ON rp.role_id = r.id
       JOIN permissions p ON p.id = rp.permission_id AND p.action_code = :action
       JOIN resources res ON res.id = p.resource_id AND res.code = :resource
       LEFT JOIN employee_module_access m ON m.employee_id = u.employee_id
      WHERE u.status = 'ACTIVE' AND (r.code IN ('ADMIN', 'HR_ADMIN', 'PAYROLL_ADMIN') OR m.hrms_enabled = TRUE)`,
    { replacements: { resource, action }, type: QueryTypes.SELECT },
  );
  const out = [];
  for (const row of rows) {
    if (employeeId == null || row.dataScope === 'ALL') out.push(Number(row.userId));
    else if (row.dataScope === 'SELF_AND_DESCENDANTS') {
      const team = await getSelfAndDescendantIds(row.employeeId);
      if (team.includes(Number(employeeId))) out.push(Number(row.userId));
    }
  }
  return [...new Set(out)];
}
