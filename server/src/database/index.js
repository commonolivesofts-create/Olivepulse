import { Sequelize } from 'sequelize';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';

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
 * Checks that the database answers. Used by the /ready endpoint.
 * @returns {Promise<{ latencyMs: number }>}
 */
export async function checkDatabaseConnection() {
  const startedAt = performance.now();
  await sequelize.query('SELECT 1');
  return { latencyMs: Math.round(performance.now() - startedAt) };
}
