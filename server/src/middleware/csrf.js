import { env } from '../config/env.js';
import { generateToken, safeEqual } from '../services/token.service.js';
import { AppError } from '../utils/AppError.js';

export const CSRF_COOKIE = 'op_csrf';
export const CSRF_HEADER = 'x-csrf-token';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Sets a new CSRF token cookie and returns the token.
 * The cookie is readable by the React app, which copies it into the X-CSRF-Token header.
 */
export function issueCsrfToken(res) {
  const token = generateToken();
  res.cookie(CSRF_COOKIE, token, {
    httpOnly: false,
    secure: env.auth.cookieSecure,
    sameSite: 'lax',
    path: '/',
  });
  return token;
}

/**
 * Protects every state-changing request (POST, PATCH, PUT, DELETE):
 * 1. if the browser sends an Origin header, it must be our own web app;
 * 2. the X-CSRF-Token header must match the op_csrf cookie (double-submit token).
 * A malicious site can make the browser send our cookies, but it cannot read them to fill in the header.
 * @param {string[]} allowedOrigins
 */
export function csrfProtection(allowedOrigins) {
  const allowed = new Set(allowedOrigins);
  return (req, res, next) => {
    if (SAFE_METHODS.has(req.method)) return next();

    const origin = req.get('origin');
    if (origin && !allowed.has(origin)) {
      req.log.warn({ origin }, 'CSRF: origin not allowed');
      return next(new AppError(403, 'CSRF_INVALID', 'This request was blocked for security reasons.'));
    }

    const cookieToken = req.cookies?.[CSRF_COOKIE];
    const headerToken = req.get(CSRF_HEADER);
    if (!cookieToken || !headerToken || !safeEqual(cookieToken, headerToken)) {
      return next(
        new AppError(403, 'CSRF_INVALID', 'Your security token is missing or has expired. Please try again.'),
      );
    }
    next();
  };
}
