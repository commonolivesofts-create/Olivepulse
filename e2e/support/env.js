import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * Settings shared by the browser tests, their servers and their set-up. Database login (host, user, password)
 * comes from server/.env on your computer, or from the CI environment; everything else is fixed here so the
 * tests can only ever use the test database.
 */
export const API_PORT = 4100;
export const WEB_PORT = 5199;
export const DB_NAME = process.env.TEST_DB_NAME || 'olivepulse_test';
if (!/_test$/.test(DB_NAME))
  throw new Error(`Refusing to run browser tests against "${DB_NAME}": it must end in _test.`);

export const SERVER_DIR = fileURLToPath(new URL('../../server/', import.meta.url));
const serverEnvFile = `${SERVER_DIR}.env`;
// Database host, user and password from server/.env (your computer); CI sets them as environment variables.
if (existsSync(serverEnvFile)) process.loadEnvFile(serverEnvFile);

export const TEST_ENV = {
  NODE_ENV: 'test',
  DB_NAME,
  APP_URL: `http://localhost:${WEB_PORT}`,
  CLIENT_ORIGIN: `http://localhost:${WEB_PORT}`,
  // Activation links are saved as files in server/.mail, where the onboarding test reads them.
  MAIL_TRANSPORT: 'file',
  // Test-only secrets — never the real ones from server/.env.
  AUTH_HASH_SECRET: 'e2e-only-secret-e2e-only-secret-0123456789',
  EMAIL_SECRET_KEY: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
  MFA_SECRET_KEY: 'AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE=',
  LOG_LEVEL: 'warn',
  // Uploaded files of the browser tests and guide pictures: their own git-ignored folder.
  UPLOAD_DIR: `${SERVER_DIR}.uploads-e2e`,
};

/** The password of every person the set-up creates (made up; the test database only). */
export const PASSWORD = 'Correct-Horse-Battery-42';
