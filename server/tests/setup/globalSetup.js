import { execSync } from 'node:child_process';
import mysql from 'mysql2/promise';

/**
 * Runs once before all test files: creates the test database if needed,
 * then applies all migrations and seeders to it.
 */
export default async function globalSetup({ config }) {
  const env = { ...process.env, ...config.env };
  const dbName = env.DB_NAME;

  // Safety: never run the destructive test setup against a real database.
  if (!/_test$/.test(dbName)) {
    throw new Error(`Refusing to run tests: DB_NAME "${dbName}" must end with "_test".`);
  }

  let connection;
  try {
    connection = await mysql.createConnection({
      host: env.DB_HOST,
      port: Number(env.DB_PORT),
      user: env.DB_USER,
      password: env.DB_PASSWORD,
    });
  } catch (error) {
    throw new Error(
      `Tests need the database server (is MySQL running in XAMPP?). Connection failed: ${error.message}`,
      {
        cause: error,
      },
    );
  }
  await connection.query(
    `CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
  );
  await connection.end();

  const run = (command) => execSync(`npx sequelize-cli ${command}`, { env, stdio: 'pipe' });
  run('db:migrate');
  run('db:seed:all');
}
