import argon2 from 'argon2';
import { COMMON_PASSWORDS } from '../utils/commonPasswords.js';

export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;

// OWASP-recommended Argon2id settings (64 MiB memory, 3 passes).
const HASH_OPTIONS = { type: argon2.argon2id, memoryCost: 65536, timeCost: 3, parallelism: 4 };

/**
 * Checks a new password against the policy (decision D-19).
 * @param {string} password
 * @param {{ email?: string }} [context]
 * @returns {string[]} problems; empty when the password is acceptable
 */
export function checkPasswordPolicy(password, { email } = {}) {
  const problems = [];
  const value = String(password ?? '');
  const lower = value.toLowerCase();

  if (value.length < PASSWORD_MIN_LENGTH) problems.push(`Use at least ${PASSWORD_MIN_LENGTH} characters.`);
  if (value.length > PASSWORD_MAX_LENGTH) problems.push(`Use at most ${PASSWORD_MAX_LENGTH} characters.`);
  if (COMMON_PASSWORDS.has(lower)) problems.push('This password is too common. Choose something less predictable.');
  if (value.length > 0 && /^(.)\1+$/.test(value)) problems.push('Do not repeat a single character.');
  if (email) {
    const emailLower = email.toLowerCase();
    const localPart = emailLower.split('@')[0];
    if (lower === emailLower || (localPart.length >= 4 && lower.includes(localPart))) {
      problems.push('Do not use your email address in your password.');
    }
  }
  return problems;
}

/** Hashes a password with Argon2id. */
export function hashPassword(password) {
  return argon2.hash(password, HASH_OPTIONS);
}

/** Verifies a password against a stored hash. Returns false for a missing hash. */
export async function verifyPassword(hash, password) {
  if (!hash) return false;
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}

// Used when the email is unknown, so a failed login takes as long as a real one
// and response time does not reveal which emails have accounts.
let dummyHashPromise;
export async function verifyAgainstDummy(password) {
  dummyHashPromise ??= hashPassword('dummy-password-for-timing-only');
  await verifyPassword(await dummyHashPromise, password);
  return false;
}
