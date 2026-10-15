import { z } from 'zod';

// Load server/.env into process.env when it exists. Real environment variables
// (for example on a production host) are never overwritten by the file.
try {
  process.loadEnvFile();
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  CLIENT_ORIGIN: z.url().default('http://localhost:5173'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),

  DB_HOST: z.string().min(1),
  DB_PORT: z.coerce.number().int().min(1).max(65535).default(3306),
  DB_NAME: z.string().min(1),
  DB_USER: z.string().min(1),
  // Empty is allowed only for local XAMPP root; production must use a real password.
  DB_PASSWORD: z.string().default(''),
  DB_LOGGING: z.stringbool().default(false),
});

/**
 * Validates environment variables and returns a frozen config object.
 * Stops the process with a readable message when something is missing or invalid.
 */
function loadEnv() {
  const result = envSchema.safeParse(process.env);

  if (!result.success) {
    const problems = result.error.issues.map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`).join('\n');
    console.error(
      `\nInvalid server environment variables:\n${problems}\n\nCheck server/.env (see server/.env.example).\n`,
    );
    process.exit(1);
  }

  const env = result.data;

  if (env.NODE_ENV === 'production' && env.DB_PASSWORD === '') {
    console.error('\nDB_PASSWORD must be set in production (use a least-privilege database user).\n');
    process.exit(1);
  }

  return Object.freeze({
    nodeEnv: env.NODE_ENV,
    isProduction: env.NODE_ENV === 'production',
    port: env.PORT,
    clientOrigin: env.CLIENT_ORIGIN,
    logLevel: env.LOG_LEVEL,
    db: Object.freeze({
      host: env.DB_HOST,
      port: env.DB_PORT,
      name: env.DB_NAME,
      user: env.DB_USER,
      password: env.DB_PASSWORD,
      logging: env.DB_LOGGING,
    }),
  });
}

export const env = loadEnv();
