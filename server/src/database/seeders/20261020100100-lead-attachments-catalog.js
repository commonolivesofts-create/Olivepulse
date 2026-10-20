/**
 * Leads, sub-projects and attachments: the tasks.attach and daily_reports.attach permissions with their default
 * grants, and the "you are now a project Lead" notification rule with its default email (D-102). Idempotent:
 * an existing rule (e.g. changed by an Admin) is left alone.
 */
import { STAGE_6_MODULES, STAGE_6_ROLE_GRANTS, permissionKeys } from '../accessCatalog.js';
import { removePermissions, seedCatalog } from '../seedCatalog.js';
import { DEFAULT_EMAILS } from '../../services/emailTemplates.js';

const EVENT = 'PROJECT_LEAD_ASSIGNED';

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function up(queryInterface) {
  const db = queryInterface.sequelize;
  const email = DEFAULT_EMAILS[EVENT];
  await db.transaction(async (transaction) => {
    await seedCatalog(db, STAGE_6_MODULES, STAGE_6_ROLE_GRANTS, transaction);
    await db.query(
      `INSERT INTO notification_rules (event_code, enabled, channel_config_json)
       VALUES (?, 1, ?) ON DUPLICATE KEY UPDATE event_code = event_code`,
      {
        transaction,
        replacements: [
          EVENT,
          JSON.stringify({ inApp: true, email: email.email, emailSubject: email.subject, emailBody: email.body }),
        ],
      },
    );
  });
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  const db = queryInterface.sequelize;
  await db.transaction(async (transaction) => {
    await db.query('DELETE FROM notification_rules WHERE event_code = ?', { transaction, replacements: [EVENT] });
    await removePermissions(db, permissionKeys(STAGE_6_MODULES), transaction);
  });
}
