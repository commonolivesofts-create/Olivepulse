import { SESSION_COOKIE, clearSessionCookie, findValidSession } from '../modules/auth/session.service.js';
import { AppError } from '../utils/AppError.js';

/**
 * Reads the session cookie and, when it is valid, sets req.auth = { session, user, employee, role, permissions }.
 * Never rejects by itself: use requireAuth / requirePermission on routes that need a signed-in user.
 */
export async function authenticate(req, res, next) {
  const token = req.cookies?.[SESSION_COOKIE];
  if (!token) return next();

  const auth = await findValidSession(token);
  if (auth) {
    req.auth = auth;
    req.log = req.log.child({ userId: Number(auth.user.id) });
  } else {
    clearSessionCookie(res);
  }
  next();
}

/** Rejects the request with 401 when nobody is signed in. */
export function requireAuth(req, res, next) {
  if (!req.auth) return next(new AppError(401, 'UNAUTHENTICATED', 'Please sign in to continue.'));
  next();
}

/**
 * Rejects with 401 when signed out, or 403 when the user lacks any of the given permission keys.
 * Record-level scope is still checked in the service.
 * @param {...string} keys e.g. 'employees.view'
 */
export function requirePermission(...keys) {
  const check = (req, res, next) => {
    if (!req.auth) return next(new AppError(401, 'UNAUTHENTICATED', 'Please sign in to continue.'));
    const missing = keys.filter((key) => !req.auth.permissions.has(key));
    if (missing.length > 0) {
      req.log.warn({ missing }, 'Permission denied');
      return next(new AppError(403, 'FORBIDDEN', 'You do not have permission to do this.'));
    }
    next();
  };
  // Lets the route walker test (tests/security.routes.test.js) see which permission every route needs.
  check.permissionKeys = { all: keys };
  return check;
}

/** Like requirePermission, but one of the keys is enough (e.g. "own reports" or "others' reports"). */
export function requireAnyPermission(...keys) {
  const check = (req, res, next) => {
    if (!req.auth) return next(new AppError(401, 'UNAUTHENTICATED', 'Please sign in to continue.'));
    if (!keys.some((key) => req.auth.permissions.has(key))) {
      req.log.warn({ anyOf: keys }, 'Permission denied');
      return next(new AppError(403, 'FORBIDDEN', 'You do not have permission to do this.'));
    }
    next();
  };
  check.permissionKeys = { any: keys };
  return check;
}
