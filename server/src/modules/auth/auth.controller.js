import { AuthSession } from '../../database/models/index.js';
import { AppError } from '../../utils/AppError.js';
import { sendSuccess } from '../../utils/response.js';
import { issueCsrfToken } from '../../middleware/csrf.js';
import { recordAudit, auditContext } from '../../services/audit.service.js';
import * as authService from './auth.service.js';
import { clearSessionCookie, listActiveSessions, revokeSession, setSessionCookie } from './session.service.js';
import { presentAuth, presentSession } from './auth.presenter.js';
import { requestPasswordResetInBackground, resetPassword as resetPasswordWithToken } from './passwordReset.service.js';

export async function csrf(req, res) {
  const csrfToken = issueCsrfToken(res);
  return sendSuccess(res, { data: { csrfToken } });
}

export async function login(req, res) {
  const result = await authService.login(req.validated.body, req);
  if (result.mfaRequired) {
    // Password correct; no session yet until the code is checked (5D-1).
    return sendSuccess(res, {
      data: { mfaRequired: true, challenge: result.challenge, expiresAt: result.expiresAt },
      message: 'Enter the code from your authenticator app.',
    });
  }
  return signedIn(res, result);
}

export async function verifyMfa(req, res) {
  return signedIn(res, await authService.verifyMfaLogin(req.validated.body, req));
}

function signedIn(res, { token, session, context }) {
  setSessionCookie(res, token);
  // A fresh CSRF token for the new session.
  const csrfToken = issueCsrfToken(res);
  return sendSuccess(res, { data: { ...presentAuth({ session, ...context }), csrfToken }, message: 'Signed in.' });
}

export async function logout(req, res) {
  await authService.logout(req);
  clearSessionCookie(res);
  return sendSuccess(res, { message: 'Signed out.' });
}

export async function logoutAll(req, res) {
  const revoked = await authService.revokeOwnSessions(req, { keepCurrent: false });
  clearSessionCookie(res);
  return sendSuccess(res, { data: { revoked }, message: 'Signed out on all devices.' });
}

export async function me(req, res) {
  return sendSuccess(res, { data: presentAuth(req.auth) });
}

export async function activate(req, res) {
  await authService.activateAccount(req.validated.body, req);
  return sendSuccess(res, { message: 'Your account is active. You can now sign in.' });
}

const FORGOT_PASSWORD_MESSAGE =
  'If an active account uses this email, a reset link is on its way. Check your inbox in a few minutes.';

export async function forgotPassword(req, res) {
  // Same answer for every email; the actual work happens after the response.
  requestPasswordResetInBackground(req.validated.body.email, { requestId: req.id });
  return sendSuccess(res, { message: FORGOT_PASSWORD_MESSAGE });
}

export async function resetPassword(req, res) {
  await resetPasswordWithToken(req.validated.body, req);
  return sendSuccess(res, { message: 'Your password has been reset. You can now sign in.' });
}

export async function changePassword(req, res) {
  const result = await authService.changePassword(req.validated.body, req);
  return sendSuccess(res, { data: result, message: 'Password changed. Your other devices were signed out.' });
}

export async function reauth(req, res) {
  const { token, expiresAt } = await authService.confirmPassword(req.validated.body, req);
  return sendSuccess(res, { data: { reauthToken: token, expiresAt }, message: 'Password confirmed.' });
}

export async function listSessions(req, res) {
  const sessions = await listActiveSessions(req.auth.user.id);
  return sendSuccess(res, { data: sessions.map((session) => presentSession(session, req.auth.session.id)) });
}

export async function revokeOneSession(req, res) {
  const session = await AuthSession.findOne({
    where: { id: req.validated.params.id, userId: req.auth.user.id, revokedAt: null },
  });
  // Someone else's session ID gets the same answer as a missing one.
  if (!session) throw new AppError(404, 'NOT_FOUND', 'Session not found.');

  await revokeSession(session, 'REVOKED_BY_USER');
  await recordAudit({
    ...auditContext(req),
    action: 'SESSION_REVOKED',
    resourceType: 'auth_session',
    resourceId: session.id,
  });

  const isCurrent = Number(session.id) === Number(req.auth.session.id);
  if (isCurrent) clearSessionCookie(res);
  return sendSuccess(res, { data: { current: isCurrent }, message: 'Session signed out.' });
}

export async function revokeOtherSessions(req, res) {
  const revoked = await authService.revokeOwnSessions(req, { keepCurrent: true });
  return sendSuccess(res, { data: { revoked }, message: 'Other devices signed out.' });
}
