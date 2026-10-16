import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

/**
 * Encrypts small secrets (the SMTP password, AUTH-004) with AES-256-GCM and EMAIL_SECRET_KEY from server/.env.
 * Stored as "v1:<iv>:<tag>:<ciphertext>" (base64). The key never touches the database, so a copy of the
 * database alone does not reveal the password.
 */
const VERSION = 'v1';

function key() {
  if (!env.emailSecretKey) {
    throw new AppError(
      409,
      'EMAIL_KEY_MISSING',
      'EMAIL_SECRET_KEY is not set in server/.env, so the password cannot be stored safely. Ask the administrator of the server to add it.',
    );
  }
  return env.emailSecretKey;
}

export const canEncrypt = () => Boolean(env.emailSecretKey);

export function encryptSecret(plain) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  return [VERSION, iv.toString('base64'), cipher.getAuthTag().toString('base64'), data.toString('base64')].join(':');
}

/** Returns the secret, or null when it cannot be read (no key, another key, or damaged). */
export function decryptSecret(stored) {
  if (!stored || !env.emailSecretKey) return null;
  try {
    const [version, iv, tag, data] = stored.split(':');
    if (version !== VERSION) return null;
    const decipher = createDecipheriv('aes-256-gcm', env.emailSecretKey, Buffer.from(iv, 'base64'));
    decipher.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}
