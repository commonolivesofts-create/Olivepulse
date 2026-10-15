// Database settings for the Sequelize CLI (db:migrate, db:seed).
// The CLI only understands CommonJS config files, hence the .cjs extension.
// The running API uses src/database/index.js, which shares the same options.

try {
  process.loadEnvFile();
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

const required = ['DB_HOST', 'DB_NAME', 'DB_USER'];
const missing = required.filter((name) => !process.env[name]);
if (missing.length > 0) {
  throw new Error(`Missing database environment variables: ${missing.join(', ')}. Check server/.env.`);
}

const config = {
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  database: process.env.DB_NAME,
  username: process.env.DB_USER,
  password: process.env.DB_PASSWORD || '',
  // "mysql" dialect + mysql2 driver works on both MySQL 8 and MariaDB.
  dialect: 'mysql',
  timezone: '+00:00',
  define: {
    charset: 'utf8mb4',
    // utf8mb4_unicode_ci exists on MariaDB 10.4 and MySQL 8 (utf8mb4_0900_ai_ci does not exist on MariaDB).
    collate: 'utf8mb4_unicode_ci',
    underscored: true,
  },
  migrationStorageTableName: 'sequelize_meta',
  seederStorage: 'sequelize',
  seederStorageTableName: 'sequelize_data',
  logging: false,
};

module.exports = {
  development: config,
  test: config,
  production: config,
};
