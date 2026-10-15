import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { env } from '../config/env.js';

/** A new random token for links and cookies (256 bits, URL-safe). Give it to the user; store only its hash. */
export function generateToken() {
  return randomBytes(32).toString('base64url');
}

/** SHA-256 hash of a token, as stored in the database. */
export function hashToken(token) {
  return createHash('sha256').update(String(token)).digest('hex');
}

/**
 * Keyed hash for personal data we only need to compare, never read back (IP address, browser string).
 * Uses AUTH_HASH_SECRET so the values cannot be reversed by guessing.
 */
export function hashPersonalData(value) {
  if (!value) return null;
  return createHmac('sha256', env.auth.hashSecret).update(String(value)).digest('hex');
}

/** Compares two strings in constant time (avoids leaking how many characters matched). */
export function safeEqual(a, b) {
  const bufferA = Buffer.from(String(a ?? ''));
  const bufferB = Buffer.from(String(b ?? ''));
  return bufferA.length === bufferB.length && timingSafeEqual(bufferA, bufferB);
}
