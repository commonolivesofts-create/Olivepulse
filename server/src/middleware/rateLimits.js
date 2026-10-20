import { rateLimit } from 'express-rate-limit';
import { AppError } from '../utils/AppError.js';

const FIFTEEN_MINUTES = 15 * 60 * 1000;

export const DEFAULT_RATE_LIMITS = Object.freeze({
  login: 10, // failed attempts per IP per 15 minutes
  activate: 10,
  forgotPassword: 5,
  resetPassword: 10,
  reauth: 10, // failed password confirmations per IP per 15 minutes
  exports: 30, // report downloads per user per 15 minutes (D-79)
  mfa: 10, // wrong two-step sign-in codes per IP per 15 minutes (5D-1)
  uploads: 60, // attached files per user per 15 minutes (D-105)
});

/**
 * Creates the rate limiters for sensitive public endpoints.
 * Counts are kept in memory: they reset on restart and are per server process (see risk R-18).
 * @param {Partial<typeof DEFAULT_RATE_LIMITS>} [overrides] lower limits for tests
 */
export function createRateLimiters(overrides = {}) {
  const limits = { ...DEFAULT_RATE_LIMITS, ...overrides };
  const make = (limit, options = {}) =>
    rateLimit({
      windowMs: FIFTEEN_MINUTES,
      limit,
      ...options,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      handler: (req, res, next) =>
        next(new AppError(429, 'RATE_LIMITED', 'Too many attempts. Please wait 15 minutes and try again.')),
    });

  return {
    // Only failed sign-ins count, so many colleagues behind one office IP can still sign in.
    login: make(limits.login, { skipSuccessfulRequests: true }),
    activate: make(limits.activate),
    forgotPassword: make(limits.forgotPassword),
    resetPassword: make(limits.resetPassword),
    reauth: make(limits.reauth, { skipSuccessfulRequests: true }),
    // Only wrong codes count. 10 wrong 6-digit guesses in 15 minutes leave a chance of about 1 in 100,000.
    mfa: make(limits.mfa, { skipSuccessfulRequests: true }),
    // Counted per signed-in user, not per IP, so one office does not share a limit.
    exports: make(limits.exports, {
      keyGenerator: (req) => `user:${req.auth.user.id}`,
      handler: (req, res, next) =>
        next(new AppError(429, 'RATE_LIMITED', 'Too many downloads. Please wait 15 minutes and try again.')),
    }),
    uploads: make(limits.uploads, {
      keyGenerator: (req) => `user:${req.auth.user.id}`,
      handler: (req, res, next) =>
        next(new AppError(429, 'RATE_LIMITED', 'Too many files at once. Please wait 15 minutes and try again.')),
    }),
  };
}
