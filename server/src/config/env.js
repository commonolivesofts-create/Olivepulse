import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

// Load server/.env into process.env when it exists. Real environment variables
// (for example on a production host) are never overwritten by the file.
try {
  process.loadEnvFile();
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    // The network address the API listens on. Production: 127.0.0.1, so only Nginx on the same server can reach it
    // (a second protection besides the firewall). Empty = every address, as before (local development).
    HOST: z.string().trim().default(''),
    CLIENT_ORIGIN: z.url().default('http://localhost:5173'),
    APP_URL: z.url().default('http://localhost:5173'),
    // More web addresses the app may be opened from (comma-separated), e.g. localhost and the PC's network address.
    EXTRA_ORIGINS: z
      .string()
      .default('')
      .transform((v) =>
        v
          .split(',')
          .map((s) => s.trim().replace(/\/+$/, ''))
          .filter(Boolean),
      )
      .pipe(z.array(z.url())),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
    // Set to the number of proxies in front of the API in production (e.g. 1 behind Nginx), so client IPs are correct.
    TRUST_PROXY: z.coerce.number().int().min(0).default(0),

    DB_HOST: z.string().min(1),
    DB_PORT: z.coerce.number().int().min(1).max(65535).default(3306),
    DB_NAME: z.string().min(1),
    DB_USER: z.string().min(1),
    // Empty is allowed only for local XAMPP root; production must use a real password.
    DB_PASSWORD: z.string().default(''),
    DB_LOGGING: z.stringbool().default(false),

    // Secret used to hash IP addresses and browser details stored with sessions.
    AUTH_HASH_SECRET: z.string().min(32, 'must be at least 32 characters (see server/.env.example)'),
    SESSION_IDLE_MINUTES: z.coerce.number().int().min(5).max(1440).default(120),
    SESSION_ABSOLUTE_HOURS: z.coerce.number().int().min(1).max(168).default(12),
    COOKIE_SECURE: z.stringbool().default(false),
    INVITE_TTL_HOURS: z.coerce.number().int().min(1).max(336).default(72),
    RESET_TTL_MINUTES: z.coerce.number().int().min(5).max(240).default(30),

    // Email: "file" saves each email in server/.mail (development), "smtp" sends it, "memory" is for tests.
    MAIL_TRANSPORT: z.enum(['file', 'smtp', 'memory']).default('file'),
    MAIL_FROM: z.string().min(3).default('OlivePulse <no-reply@olivepulse.local>'),
    SMTP_HOST: z.string().optional(),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
    SMTP_SECURE: z.stringbool().default(false),
    SMTP_USER: z.string().optional(),
    SMTP_PASSWORD: z.string().optional(),

    // Key that encrypts the SMTP password saved in Administration → Email (AES-256-GCM). 32 random bytes,
    // base64-encoded. Without it the email screen works but cannot save a password.
    EMAIL_SECRET_KEY: z
      .string()
      .optional()
      .refine((value) => !value || Buffer.from(value, 'base64').length === 32, {
        message: 'must be 32 random bytes in base64 (see server/.env.example)',
      }),

    // Key that encrypts the authenticator-app secrets of two-step sign-in (5D-1). 32 random bytes, base64.
    // Separate from EMAIL_SECRET_KEY, so changing one never breaks the other. Without it, two-step sign-in
    // cannot be set up; people who already use it cannot sign in until it is restored (or npm run mfa:reset).
    MFA_SECRET_KEY: z
      .string()
      .optional()
      .refine((value) => !value || Buffer.from(value, 'base64').length === 32, {
        message: 'must be 32 random bytes in base64 (see server/.env.example)',
      }),

    // Key that encrypts employees' bank account numbers (Stage 10A). 32 random bytes, base64. Separate from the
    // other keys. Without it, payroll profiles can be saved without a bank account number.
    PAYROLL_SECRET_KEY: z
      .string()
      .optional()
      .refine((value) => !value || Buffer.from(value, 'base64').length === 32, {
        message: 'must be 32 random bytes in base64 (see server/.env.example)',
      }),

    // Where uploaded files (attachments) are stored: a folder outside the web root that survives updates.
    // Empty = server/.uploads (local development, git-ignored). Production must set a full path outside the release
    // folders, e.g. /opt/olivepulse/shared/uploads (D-106).
    UPLOAD_DIR: z.string().trim().default(''),

    // Background worker (npm run worker): how often it looks for work, in seconds.
    WORKER_INTERVAL_SECONDS: z.coerce.number().int().min(5).max(600).default(30),
  })
  .superRefine((env, ctx) => {
    if (env.MAIL_TRANSPORT === 'smtp' && !env.SMTP_HOST) {
      ctx.addIssue({ code: 'custom', path: ['SMTP_HOST'], message: 'is required when MAIL_TRANSPORT=smtp' });
    }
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
  const isProduction = env.NODE_ENV === 'production';

  if (isProduction && env.DB_PASSWORD === '') {
    console.error('\nDB_PASSWORD must be set in production (use a least-privilege database user).\n');
    process.exit(1);
  }
  // A release folder is replaced on every update, so production files must live elsewhere (D-106).
  if (isProduction && !path.isAbsolute(env.UPLOAD_DIR)) {
    console.error('\nUPLOAD_DIR must be a full path in production, e.g. /opt/olivepulse/shared/uploads.\n');
    process.exit(1);
  }
  const uploadDir = env.UPLOAD_DIR
    ? path.resolve(env.UPLOAD_DIR)
    : fileURLToPath(new URL('../../.uploads/', import.meta.url));

  return Object.freeze({
    nodeEnv: env.NODE_ENV,
    isProduction,
    port: env.PORT,
    host: env.HOST || undefined,
    clientOrigin: env.CLIENT_ORIGIN,
    appUrl: env.APP_URL.replace(/\/+$/, ''),
    extraOrigins: env.EXTRA_ORIGINS,
    logLevel: env.LOG_LEVEL,
    trustProxy: env.TRUST_PROXY,
    db: Object.freeze({
      host: env.DB_HOST,
      port: env.DB_PORT,
      name: env.DB_NAME,
      user: env.DB_USER,
      password: env.DB_PASSWORD,
      logging: env.DB_LOGGING,
    }),
    auth: Object.freeze({
      hashSecret: env.AUTH_HASH_SECRET,
      sessionIdleMinutes: env.SESSION_IDLE_MINUTES,
      sessionAbsoluteHours: env.SESSION_ABSOLUTE_HOURS,
      // Cookies are always Secure in production, whatever COOKIE_SECURE says.
      cookieSecure: isProduction || env.COOKIE_SECURE,
      inviteTtlHours: env.INVITE_TTL_HOURS,
      resetTtlMinutes: env.RESET_TTL_MINUTES,
    }),
    mail: Object.freeze({
      transport: env.MAIL_TRANSPORT,
      from: env.MAIL_FROM,
      smtp: Object.freeze({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_SECURE,
        user: env.SMTP_USER,
        password: env.SMTP_PASSWORD,
      }),
    }),
    emailSecretKey: env.EMAIL_SECRET_KEY ? Buffer.from(env.EMAIL_SECRET_KEY, 'base64') : null,
    mfaSecretKey: env.MFA_SECRET_KEY ? Buffer.from(env.MFA_SECRET_KEY, 'base64') : null,
    payrollSecretKey: env.PAYROLL_SECRET_KEY ? Buffer.from(env.PAYROLL_SECRET_KEY, 'base64') : null,
    worker: Object.freeze({ intervalSeconds: env.WORKER_INTERVAL_SECONDS }),
    uploadDir,
  });
}

export const env = loadEnv();
