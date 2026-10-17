import { sendSuccess } from '../../utils/response.js';
import * as mfa from './mfa.service.js';

/** Your own two-step sign-in (5D-1). The routes check sign-in and, where needed, a password confirmation. */

export async function status(req, res) {
  sendSuccess(res, { data: await mfa.getStatus(req.auth) });
}

export async function startSetup(req, res) {
  sendSuccess(res, {
    data: await mfa.startSetup(req.auth, req),
    message: 'Scan the QR code with your authenticator app, then enter the code it shows.',
  });
}

export async function confirm(req, res) {
  sendSuccess(res, {
    data: await mfa.confirmSetup(req.auth, req.validated.body, req),
    message: 'Two-step sign-in is on. Save your recovery codes now — they are shown only once.',
  });
}

export async function disable(req, res) {
  await mfa.disable(req.auth, req.validated.body, req);
  sendSuccess(res, { data: null, message: 'Two-step sign-in is off.' });
}

export async function replaceRecoveryCodes(req, res) {
  sendSuccess(res, {
    data: await mfa.replaceRecoveryCodes(req.auth, req.validated.body, req),
    message: 'New recovery codes made. The old ones no longer work — save these now.',
  });
}
