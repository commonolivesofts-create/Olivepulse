import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

/**
 * Encrypts small secrets with AES-256-GCM: the SMTP password (AUTH-004, EMAIL_SECRET_KEY) and the
 * authenticator-app secrets of two-step sign-in (5D-1, MFA_SECRET_KEY). Stored as
 * "v1:<iv>:<tag>:<ciphertext>" (base64). The keys never touch the database, so a copy of the database alone
 * does not reveal the secrets.
 */
const VERSION = 'v1';

function seal(plain, key) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  return [VERSION, iv.toString('base64'), cipher.getAuthTag().toString('base64'), data.toString('base64')].join(':');
}

/** The secret, or null when it cannot be read (no key, another key, or damaged). */
function open(stored, key) {
  if (!stored || !key) return null;
  try {
    const [version, iv, tag, data] = stored.split(':');
    if (version !== VERSION) return null;
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'));
    decipher.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

// ---------- SMTP password (EMAIL_SECRET_KEY) ----------

export const canEncrypt = () => Boolean(env.emailSecretKey);

export function encryptSecret(plain) {
  if (!env.emailSecretKey) {
    throw new AppError(
      409,
      'EMAIL_KEY_MISSING',
      'EMAIL_SECRET_KEY is not set in server/.env, so the password cannot be stored safely. Ask the administrator of the server to add it.',
    );
  }
  return seal(plain, env.emailSecretKey);
}

export const decryptSecret = (stored) => open(stored, env.emailSecretKey);

// ---------- Two-step sign-in secrets (MFA_SECRET_KEY) ----------

export const canEncryptMfa = () => Boolean(env.mfaSecretKey);

export function encryptMfaSecret(plain) {
  if (!env.mfaSecretKey) {
    throw new AppError(
      409,
      'MFA_KEY_MISSING',
      'Two-step sign-in is not available yet: MFA_SECRET_KEY is not set in server/.env. Ask the administrator of the server to add it.',
    );
  }
  return seal(plain, env.mfaSecretKey);
}

export const decryptMfaSecret = (stored) => open(stored, env.mfaSecretKey);

// ---------- Bank account numbers (PAYROLL_SECRET_KEY, Stage 10A) ----------

export const canEncryptPayroll = () => Boolean(env.payrollSecretKey);

export function encryptPayrollSecret(plain) {
  if (!env.payrollSecretKey) {
    throw new AppError(
      409,
      'PAYROLL_KEY_MISSING',
      'PAYROLL_SECRET_KEY is not set in server/.env, so the bank account number cannot be stored safely. Ask the administrator of the server to add it.',
    );
  }
  return seal(plain, env.payrollSecretKey);
}

export const decryptPayrollSecret = (stored) => open(stored, env.payrollSecretKey);
