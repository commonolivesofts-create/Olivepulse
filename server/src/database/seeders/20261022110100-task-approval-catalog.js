/**
 * Approval for tasks created by Employees: the four notification rules with their default emails (D-126, D-131) and
 * the company setting "Tasks created by Employees need approval", on by default (D-129). Idempotent: a rule or a
 * setting that already exists (e.g. changed by an Admin) is left alone.
 */
import { DEFAULT_EMAILS } from '../../services/emailTemplates.js';
import { TASK_APPROVAL_SETTING as APPROVAL_SETTING } from '../models/tasks.js';

const EVENTS = ['TASK_APPROVAL_REQUESTED', 'TASK_APPROVED', 'TASK_REJECTED', 'TASK_APPROVAL_REMINDER'];

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function up(queryInterface) {
  const db = queryInterface.sequelize;
  await db.transaction(async (transaction) => {
    for (const event of EVENTS) {
      const email = DEFAULT_EMAILS[event];
      await db.query(
        `INSERT INTO notification_rules (event_code, enabled, channel_config_json)
         VALUES (?, 1, ?) ON DUPLICATE KEY UPDATE event_code = event_code`,
        {
          transaction,
          replacements: [
            event,
            JSON.stringify({ inApp: true, email: email.email, emailSubject: email.subject, emailBody: email.body }),
          ],
        },
      );
    }
    await db.query(
      `INSERT INTO system_settings (setting_key, value_json) VALUES (?, ?)
       ON DUPLICATE KEY UPDATE setting_key = setting_key`,
      { transaction, replacements: [APPROVAL_SETTING, JSON.stringify(true)] },
    );
  });
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  const db = queryInterface.sequelize;
  await db.transaction(async (transaction) => {
    await db.query('DELETE FROM notification_rules WHERE event_code IN (?)', { transaction, replacements: [EVENTS] });
    await db.query('DELETE FROM system_settings WHERE setting_key = ?', {
      transaction,
      replacements: [APPROVAL_SETTING],
    });
  });
}
