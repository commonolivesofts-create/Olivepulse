/**
 * Stage 4D: email permissions, and the email part of each reminder rule (on/off, subject, text — D-65).
 * Idempotent: a rule that already has email settings (e.g. changed by an Admin) is left alone.
 */
import { STAGE_4D_MODULES, permissionKeys } from '../accessCatalog.js';
import { removePermissions, seedCatalog } from '../seedCatalog.js';
import { DEFAULT_EMAILS } from '../../services/emailTemplates.js';

// The seeders run on their own connection (Sequelize CLI). These values are always objects, never strings,
// so "a string means MariaDB's JSON text" is safe here (see database/jsonValue.js).
const parse = (value) => (typeof value === 'string' ? JSON.parse(value) : (value ?? {}));

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function up(queryInterface) {
  const db = queryInterface.sequelize;
  await db.transaction(async (transaction) => {
    await seedCatalog(db, STAGE_4D_MODULES, {}, transaction);
    const [rules] = await db.query('SELECT id, event_code, channel_config_json FROM notification_rules', {
      transaction,
    });
    for (const rule of rules) {
      const defaults = DEFAULT_EMAILS[rule.event_code];
      const config = parse(rule.channel_config_json);
      if (!defaults || 'email' in config) continue;
      const merged = { ...config, email: defaults.email, emailSubject: defaults.subject, emailBody: defaults.body };
      await db.query('UPDATE notification_rules SET channel_config_json = ? WHERE id = ?', {
        transaction,
        replacements: [JSON.stringify(merged), rule.id],
      });
    }
  });
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  const db = queryInterface.sequelize;
  await db.transaction(async (transaction) => {
    await removePermissions(db, permissionKeys(STAGE_4D_MODULES), transaction);
    await db.query("DELETE FROM resources WHERE code = 'email_settings'", { transaction });
    const [rules] = await db.query('SELECT id, channel_config_json FROM notification_rules', { transaction });
    for (const rule of rules) {
      const { email: _email, emailSubject: _subject, emailBody: _body, ...rest } = parse(rule.channel_config_json);
      await db.query('UPDATE notification_rules SET channel_config_json = ? WHERE id = ?', {
        transaction,
        replacements: [JSON.stringify(rest), rule.id],
      });
    }
  });
}
