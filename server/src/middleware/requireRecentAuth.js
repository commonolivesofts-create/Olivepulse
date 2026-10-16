import { verifyReauthToken } from '../services/reauth.service.js';
import { AppError } from '../utils/AppError.js';

export const REAUTH_HEADER = 'x-reauth-token';

/**
 * Requires a password confirmation from the last 15 minutes (decision D-15),
 * sent as the X-Reauth-Token header (get one from POST /auth/reauth).
 * Use after requirePermission on role and permission changes.
 */
export function requireRecentAuth(req, res, next) {
  if (!req.auth) return next(new AppError(401, 'UNAUTHENTICATED', 'Please sign in to continue.'));
  if (!verifyReauthToken(req.get(REAUTH_HEADER), req.auth.session.id)) {
    return next(new AppError(403, 'REAUTH_REQUIRED', 'Please confirm your password to continue.'));
  }
  next();
}
