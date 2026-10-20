/**
 * Email templates. Subjects never contain personal data (NOT-003).
 * Each template returns { subject, text, html }.
 */

const escapeHtml = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch],
  );

function layout({ heading, paragraphs, buttonLabel, url, footer }) {
  const body = paragraphs.map((p) => `<p style="margin:0 0 14px">${escapeHtml(p)}</p>`).join('');
  return `<!doctype html>
<html><body style="margin:0;padding:24px;background:#f4f7f8;font-family:Segoe UI,Roboto,Arial,sans-serif;color:#223848;font-size:14px;line-height:1.5">
  <div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #dde4e8;border-radius:8px;padding:24px">
    <p style="margin:0 0 16px;font-weight:600;color:#136c65">OlivePulse</p>
    <h1 style="margin:0 0 14px;font-size:18px">${escapeHtml(heading)}</h1>
    ${body}
    <p style="margin:20px 0"><a href="${escapeHtml(url)}" style="display:inline-block;background:#136c65;color:#ffffff;text-decoration:none;padding:10px 16px;border-radius:6px;font-weight:600">${escapeHtml(buttonLabel)}</a></p>
    <p style="margin:0 0 14px;font-size:13px;color:#5a6b78">If the button does not work, copy this link into your browser:<br><span style="word-break:break-all">${escapeHtml(url)}</span></p>
    <p style="margin:0;font-size:13px;color:#5a6b78">${escapeHtml(footer)}</p>
  </div>
</body></html>`;
}

/** Invitation for a new employee to activate their account. */
export function invitationEmail({ firstName, url, expiresInHours }) {
  const paragraphs = [
    `Hello ${firstName},`,
    'An OlivePulse account has been created for you. Open the link below to choose your password and activate your account.',
    `The link can be used once and is valid for ${expiresInHours} hours.`,
  ];
  const footer = 'If you were not expecting this email, you can ignore it.';
  return {
    subject: 'Activate your OlivePulse account',
    text: `${paragraphs.join('\n\n')}\n\n${url}\n\n${footer}\n`,
    html: layout({ heading: 'Activate your account', paragraphs, buttonLabel: 'Choose your password', url, footer }),
  };
}

/** Password reset link. */
export function passwordResetEmail({ firstName, url, expiresInMinutes }) {
  const paragraphs = [
    `Hello ${firstName},`,
    'We received a request to reset your OlivePulse password. Open the link below to choose a new one.',
    `The link can be used once and is valid for ${expiresInMinutes} minutes. After the reset, you will be signed out on all devices.`,
  ];
  const footer = 'If you did not ask for this, ignore this email — your password will not change.';
  return {
    subject: 'Reset your OlivePulse password',
    text: `${paragraphs.join('\n\n')}\n\n${url}\n\n${footer}\n`,
    html: layout({ heading: 'Reset your password', paragraphs, buttonLabel: 'Choose a new password', url, footer }),
  };
}

const MFA_CHANGES = {
  ENABLED: {
    heading: 'Two-step sign-in is on',
    text: 'Two-step sign-in was turned on for your OlivePulse account. From now on you sign in with your password and a code from your authenticator app.',
  },
  DISABLED: {
    heading: 'Two-step sign-in is off',
    text: 'Two-step sign-in was turned off for your OlivePulse account. You now sign in with your password only.',
  },
  RECOVERY_USED: {
    heading: 'A recovery code was used',
    text: 'Someone signed in to your OlivePulse account with one of your recovery codes. Each code works only once.',
  },
  CODES_REPLACED: {
    heading: 'New recovery codes',
    text: 'New recovery codes were made for your OlivePulse account. The old ones no longer work.',
  },
  REMOVED_BY_ADMIN: {
    heading: 'Two-step sign-in was removed',
    text: 'An administrator removed two-step sign-in from your OlivePulse account, for example because you lost your phone. You can turn it on again under My account → Two-step sign-in.',
  },
  RESET_ON_SERVER: {
    heading: 'Two-step sign-in was removed',
    text: 'Two-step sign-in was removed from your OlivePulse account with the emergency command on the server. You can turn it on again under My account → Two-step sign-in.',
  },
};

/**
 * Server monitor alert (Stage 5E, npm run monitor) to an Admin: what is wrong now and what is fixed again.
 * @param {{ firstName: string, problems: string[], recovered: string[], url: string }} options
 */
export function serverAlertEmail({ firstName, problems, recovered, url }) {
  const paragraphs = [`Hello ${firstName},`];
  if (problems.length > 0) {
    paragraphs.push('The OlivePulse server check found a problem:', ...problems.map((p) => `• ${p}`));
  } else {
    paragraphs.push('Everything the OlivePulse server check looks at is working again.');
  }
  if (recovered.length > 0) paragraphs.push('Working again:', ...recovered.map((p) => `• ${p}`));
  paragraphs.push('The server runbook (docs/deployment/runbook.md, "Monitoring") says what to do for each problem.');
  const footer = 'This email comes from the check that runs on the server every 5 minutes.';
  return {
    subject: problems.length > 0 ? 'OlivePulse server alert' : 'OlivePulse server: working again',
    text: `${paragraphs.join('\n\n')}\n\n${url}\n\n${footer}\n`,
    html: layout({
      heading: problems.length > 0 ? 'Server alert' : 'Working again',
      paragraphs,
      buttonLabel: 'Open System status',
      url,
      footer,
    }),
  };
}

/** Security notice when two-step sign-in changes (5D-1). No codes or secrets are ever in the email. */
export function mfaChangedEmail({ firstName, change, url }) {
  const { heading, text } = MFA_CHANGES[change];
  const paragraphs = [`Hello ${firstName},`, text];
  const footer = 'If this was not you or someone you asked, tell your administrator straight away.';
  return {
    subject: 'Security notice for your OlivePulse account',
    text: `${paragraphs.join('\n\n')}\n\n${url}\n\n${footer}\n`,
    html: layout({ heading, paragraphs, buttonLabel: 'Open OlivePulse', url, footer }),
  };
}
