import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import nodemailer from 'nodemailer';
import { env } from '../../config/env.js';
import { logger } from '../../utils/logger.js';

/** Folder for development emails: server/.mail (git-ignored). */
export const MAIL_DIR = fileURLToPath(new URL('../../../.mail/', import.meta.url));

/** Emails "sent" with MAIL_TRANSPORT=memory (tests read them from here). */
export const sentMail = [];

let transporter;
function getTransporter() {
  if (transporter) return transporter;
  if (env.mail.transport === 'smtp') {
    const { host, port, secure, user, password } = env.mail.smtp;
    transporter = nodemailer.createTransport({
      host,
      port,
      secure,
      auth: user ? { user, pass: password } : undefined,
    });
  } else {
    // Builds the full email (.eml) without sending it anywhere.
    transporter = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: 'windows' });
  }
  return transporter;
}

/**
 * Sends one email (decision D-12). Development saves it to server/.mail/ instead of sending.
 * Throws when sending fails; callers decide whether that is fatal.
 * @param {{ to: string, subject: string, text: string, html: string, devNote?: string }} message
 *   devNote is printed in the API terminal in file mode only (e.g. the activation link).
 */
export async function sendMail({ to, subject, text, html, devNote }) {
  const info = await getTransporter().sendMail({ from: env.mail.from, to, subject, text, html });

  if (env.mail.transport === 'memory') {
    sentMail.push({ to, subject, text, html });
    return;
  }

  if (env.mail.transport === 'file') {
    await mkdir(MAIL_DIR, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const fileName = `${stamp}-${to.replace(/[^a-z0-9@._-]/gi, '_')}.eml`;
    const filePath = path.join(MAIL_DIR, fileName);
    await writeFile(filePath, info.message);
    logger.info(`Email to ${to} saved to server/.mail/${fileName}${devNote ? `\n    ${devNote}` : ''}`);
    return;
  }

  logger.info({ messageId: info.messageId }, `Email sent to ${to}`);
}
