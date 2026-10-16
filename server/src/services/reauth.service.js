import { createHmac } from 'node:crypto';
import { env } from '../config/env.js';
import { safeEqual } from './token.service.js';

/** How long a password confirmation stays valid (decision D-15). */
export const REAUTH_MINUTES = 15;

const sign = (payload) => createHmac('sha256', env.auth.hashSecret).update(`reauth:${payload}`).digest('base64url');

/**
 * A short-lived proof that the signed-in user just re-entered their password.
 * Stateless: "<sessionId>.<expiresAtMs>.<signature>". It only works for the session that created it,
 * so signing out (or any session revocation) makes it useless. No database column needed.
 * @returns {{ token: string, expiresAt: Date }}
 */
export function issueReauthToken(sessionId) {
  const expiresAt = new Date(Date.now() + REAUTH_MINUTES * 60 * 1000);
  const payload = `${Number(sessionId)}.${expiresAt.getTime()}`;
  return { token: `${payload}.${sign(payload)}`, expiresAt };
}

/** True when the token is genuine, unexpired and belongs to this session. */
export function verifyReauthToken(token, sessionId) {
  if (typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [tokenSessionId, expiresAtMs, signature] = parts;
  if (Number(tokenSessionId) !== Number(sessionId)) return false;
  if (!(Number(expiresAtMs) > Date.now())) return false;
  return safeEqual(signature, sign(`${tokenSessionId}.${expiresAtMs}`));
}
