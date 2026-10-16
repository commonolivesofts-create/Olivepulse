import { apiRequest } from '../../services/apiClient.js';

/**
 * The 15-minute password confirmation token (decision D-15). Kept in memory only:
 * it disappears on reload or sign-out and is never written to browser storage.
 */
let current = null; // { token, expiresAt: number }

/** Shown to callers when the person closes the "Confirm your password" dialog. */
export class ReauthCancelled extends Error {
  constructor() {
    super('Password confirmation was cancelled.');
    this.name = 'ReauthCancelled';
  }
}

/** A token that is still valid for at least another 30 seconds, or null. */
export function getValidReauthToken() {
  if (current && current.expiresAt - Date.now() > 30_000) return current.token;
  current = null;
  return null;
}

export function clearReauthToken() {
  current = null;
}

/** POST /auth/reauth: checks the password and stores the token. */
export async function confirmPassword(password) {
  const { data } = await apiRequest('/auth/reauth', { method: 'POST', body: { password } });
  current = { token: data.reauthToken, expiresAt: new Date(data.expiresAt).getTime() };
  return current.token;
}

/** Header for requests that need a recent password confirmation. */
export const reauthHeader = (token) => ({ 'X-Reauth-Token': token });
