import { Sequelize } from 'sequelize';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';
import { rememberServerVersion } from './jsonValue.js';

/**
 * Shared Sequelize instance. Tables are created only by migrations
 * (npm run db:migrate) — never call sequelize.sync().
 */
export const sequelize = new Sequelize(env.db.name, env.db.user, env.db.password, {
  host: env.db.host,
  port: env.db.port,
  // "mysql" dialect + mysql2 driver works on both MySQL 8 and MariaDB.
  dialect: 'mysql',
  timezone: '+00:00',
  define: {
    charset: 'utf8mb4',
    collate: 'utf8mb4_unicode_ci',
    underscored: true,
  },
  pool: { max: 10, min: 0, acquire: 15000, idle: 10000 },
  logging: env.db.logging ? (sql) => logger.debug({ sql }, 'SQL') : false,
});

/**
 * MySQL 8's default SQL mode on every connection, also on the local MariaDB (XAMPP is not strict by default).
 * Strict mode refuses values that do not fit their column instead of silently cutting them, so such bugs show
 * up on your computer and in tests, not first in production. MariaDB 10.4 supports all of these modes.
 */
export const SQL_MODE =
  'ONLY_FULL_GROUP_BY,STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION';
sequelize.addHook('afterConnect', async (connection) => {
  const db = connection.promise();
  await db.query(`SET SESSION sql_mode = '${SQL_MODE}'`);
  // Which database this is decides how JSON columns are read (database/jsonValue.js).
  const [[{ version }]] = await db.query('SELECT VERSION() AS version');
  rememberServerVersion(version);
});

/**
 * Automatic created_at / updated_at keep their milliseconds, like every other instant (blueprint: DATETIME(3)).
 * Without this, Sequelize types them as plain DATE and drops the milliseconds, so events of the same second
 * from different tables could be shown in the wrong order.
 */
sequelize.addHook('beforeDefine', (attributes, options) => {
  if (options.timestamps === false) return;
  for (const name of ['createdAt', 'updatedAt']) {
    if (options[name] !== false && !attributes[name]) {
      attributes[name] = { type: Sequelize.DATE(3), allowNull: false };
    }
  }
});

/**
 * Checks that the database answers. Used by the /ready endpoint.
 * @returns {Promise<{ latencyMs: number }>}
 */
export async function checkDatabaseConnection() {
  const startedAt = performance.now();
  await sequelize.query('SELECT 1');
  return { latencyMs: Math.round(performance.now() - startedAt) };
}
