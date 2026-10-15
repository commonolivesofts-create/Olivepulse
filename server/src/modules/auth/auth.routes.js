import { Router } from 'express';
import { requireAuth, requirePermission } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import * as controller from './auth.controller.js';
import { activateSchema, changePasswordSchema, loginSchema, sessionIdSchema } from './auth.validators.js';

/** @param {{ rateLimiters: ReturnType<import('../../middleware/rateLimits.js').createRateLimiters> }} deps */
export function createAuthRouter({ rateLimiters }) {
  const router = Router();

  // Public
  router.get('/auth/csrf', controller.csrf);
  router.post('/auth/login', rateLimiters.login, validate(loginSchema), controller.login);
  router.post('/auth/activate', rateLimiters.activate, validate(activateSchema), controller.activate);

  // Signed in
  router.get('/auth/me', requireAuth, controller.me);
  router.post('/auth/logout', requireAuth, controller.logout);
  router.post('/auth/logout-all', requireAuth, controller.logoutAll);
  router.post('/auth/change-password', requireAuth, validate(changePasswordSchema), controller.changePassword);
  router.get('/auth/sessions', requirePermission('sessions.view_own'), controller.listSessions);
  router.post('/auth/sessions/revoke-others', requirePermission('sessions.revoke_own'), controller.revokeOtherSessions);
  router.delete(
    '/auth/sessions/:id',
    requirePermission('sessions.revoke_own'),
    validate(sessionIdSchema),
    controller.revokeOneSession,
  );

  return router;
}
