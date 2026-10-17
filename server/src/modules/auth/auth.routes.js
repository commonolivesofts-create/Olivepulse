import { Router } from 'express';
import { requireAuth, requirePermission } from '../../middleware/authenticate.js';
import { requireRecentAuth } from '../../middleware/requireRecentAuth.js';
import * as mfa from './mfa.controller.js';
import { validate } from '../../middleware/validate.js';
import * as controller from './auth.controller.js';
import {
  activateSchema,
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  mfaCodeSchema,
  mfaVerifySchema,
  reauthSchema,
  resetPasswordSchema,
  sessionIdSchema,
} from './auth.validators.js';

/** @param {{ rateLimiters: ReturnType<import('../../middleware/rateLimits.js').createRateLimiters> }} deps */
export function createAuthRouter({ rateLimiters }) {
  const router = Router();

  // Public
  router.get('/auth/csrf', controller.csrf);
  router.post('/auth/login', rateLimiters.login, validate(loginSchema), controller.login);
  router.post('/auth/activate', rateLimiters.activate, validate(activateSchema), controller.activate);
  // Second sign-in step: the challenge from /auth/login plus a code (5D-1).
  router.post('/auth/mfa/verify', rateLimiters.mfa, validate(mfaVerifySchema), controller.verifyMfa);
  router.post(
    '/auth/forgot-password',
    rateLimiters.forgotPassword,
    validate(forgotPasswordSchema),
    controller.forgotPassword,
  );
  router.post(
    '/auth/reset-password',
    rateLimiters.resetPassword,
    validate(resetPasswordSchema),
    controller.resetPassword,
  );

  // Signed in
  router.get('/auth/me', requireAuth, controller.me);
  router.post('/auth/logout', requireAuth, controller.logout);
  router.post('/auth/logout-all', requireAuth, controller.logoutAll);
  router.post('/auth/change-password', requireAuth, validate(changePasswordSchema), controller.changePassword);
  router.post('/auth/reauth', requireAuth, rateLimiters.reauth, validate(reauthSchema), controller.reauth);
  router.get('/auth/sessions', requirePermission('sessions.view_own'), controller.listSessions);

  router.post('/auth/sessions/revoke-others', requirePermission('sessions.revoke_own'), controller.revokeOtherSessions);
  router.delete(
    '/auth/sessions/:id',
    requirePermission('sessions.revoke_own'),
    validate(sessionIdSchema),
    controller.revokeOneSession,
  );

  // Two-step sign-in, your own (5D-1). Starting, turning off and new codes need a password confirmation.
  router.get('/auth/mfa', requireAuth, mfa.status);
  router.post('/auth/mfa/setup', requireAuth, requireRecentAuth, mfa.startSetup);
  router.post('/auth/mfa/confirm', requireAuth, rateLimiters.mfa, validate(mfaCodeSchema), mfa.confirm);
  router.post(
    '/auth/mfa/disable',
    requireAuth,
    requireRecentAuth,
    rateLimiters.mfa,
    validate(mfaCodeSchema),
    mfa.disable,
  );
  router.post(
    '/auth/mfa/recovery-codes',
    requireAuth,
    requireRecentAuth,
    rateLimiters.mfa,
    validate(mfaCodeSchema),
    mfa.replaceRecoveryCodes,
  );

  return router;
}
