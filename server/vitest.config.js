import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Database credentials come from server/.env when it exists (XAMPP root locally);
// the database name is always the separate test database, which the tests wipe.
try {
  process.loadEnvFile();
} catch {
  // No .env file (e.g. CI): the defaults below are used.
}

const testDbName = process.env.TEST_DB_NAME || 'olivepulse_test';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
    globalSetup: ['tests/setup/globalSetup.js'],
    setupFiles: ['tests/setup/perFile.js'],
    // Test files share one database, so they run one after another.
    fileParallelism: false,
    testTimeout: 20000,
    hookTimeout: 120000,
    env: {
      NODE_ENV: 'test',
      DB_HOST: process.env.DB_HOST || '127.0.0.1',
      DB_PORT: process.env.DB_PORT || '3306',
      DB_USER: process.env.DB_USER || 'root',
      DB_PASSWORD: process.env.DB_PASSWORD || '',
      DB_NAME: testDbName,
      AUTH_HASH_SECRET: 'test-only-secret-test-only-secret-0123456789',
      APP_URL: 'http://localhost:5173',
      CLIENT_ORIGIN: 'http://localhost:5173',
      // Emails are kept in memory (see sentMail in mail.service.js), never written or sent.
      MAIL_TRANSPORT: 'memory',
      // Test-only key for the encrypted SMTP password (32 bytes of zeros, base64).
      EMAIL_SECRET_KEY: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
      // Test-only key for two-step sign-in secrets (32 bytes of ones, base64) — different from the email key.
      MFA_SECRET_KEY: 'AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE=',
      PAYROLL_SECRET_KEY: 'AgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgI=',
      // Uploaded test files go to their own git-ignored folder, never the development one.
      UPLOAD_DIR: fileURLToPath(new URL('./.uploads-test/', import.meta.url)),
    },
  },
});
