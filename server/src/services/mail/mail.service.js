import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import nodemailer from 'nodemailer';
import { env } from '../../config/env.js';
import { EmailSettings } from '../../database/models/index.js';
import { logger } from '../../utils/logger.js';
import { decryptSecret } from '../secretBox.js';

/** Folder for development emails: server/.mail (git-ignored). */
export const MAIL_DIR = fileURLToPath(new URL('../../../.mail/', import.meta.url));

/** Emails "sent" with MAIL_TRANSPORT=memory (tests read them from here). */
export const sentMail = [];

/**
 * Where emails go (decisions D-6, D-12, D-64), checked on every email so a change in Administration → Email
 * applies at once, also in the worker:
 *   1. MAIL_TRANSPORT=memory (tests) — always wins, nothing leaves the process;
 *   2. SMTP saved and switched on by an Admin in Administration → Email (password stored encrypted);
 *   3. otherwise MAIL_TRANSPORT from server/.env: "file" (development: saved in server/.mail) or "smtp".
 */
export async function currentTransport() {
  if (env.mail.transport === 'memory') return { kind: 'memory', label: 'Tests (kept in memory)' };
  const settings = await EmailSettings.findOne({ where: { active: true } });
  if (settings) {
    return {
      kind: 'smtp-admin',
      label: `SMTP server ${settings.host}:${settings.port} (Administration → Email)`,
      from: { name: settings.fromName, address: settings.fromAddress },
      transporter: transporterFor(settings),
    };
  }
  if (env.mail.transport === 'smtp') {
    return {
      kind: 'smtp-env',
      label: `SMTP server ${env.mail.smtp.host} (server/.env)`,
      from: env.mail.from,
      transporter: envTransporter(),
    };
  }
  return { kind: 'file', label: 'Development: saved in server/.mail, nothing is sent' };
}

const cache = new Map();
/** One nodemailer transport per saved version of the settings. */
function transporterFor(settings) {
  const version = `${settings.id}:${new Date(settings.updatedAt).getTime()}`;
  if (!cache.has(version)) {
    cache.clear();
    const password = decryptSecret(settings.encryptedSecretRef);
    cache.set(
      version,
      nodemailer.createTransport({
        host: settings.host,
        port: settings.port,
        secure: settings.tlsMode === 'TLS',
        requireTLS: settings.tlsMode === 'STARTTLS',
        ignoreTLS: settings.tlsMode === 'NONE',
        auth: settings.username ? { user: settings.username, pass: password ?? '' } : undefined,
        connectionTimeout: 15000,
        greetingTimeout: 15000,
        socketTimeout: 30000,
      }),
    );
  }
  return cache.get(version);
}

let fromEnv;
function envTransporter() {
  if (!fromEnv) {
    const { host, port, secure, user, password } = env.mail.smtp;
    fromEnv = nodemailer.createTransport({ host, port, secure, auth: user ? { user, pass: password } : undefined });
  }
  return fromEnv;
}

// Builds the full email (.eml) without sending it anywhere.
const fileTransporter = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: 'windows' });

/**
 * Sends one email to one person — never a list of recipients (NOT-003). Development saves it to server/.mail/.
 * Throws when sending fails (with err.code such as EAUTH or ECONNECTION); callers decide what that means.
 * @param {{ to: string, subject: string, text: string, html?: string, devNote?: string }} message
 *   devNote is printed in the API terminal in file mode only (e.g. the activation link).
 * @returns {Promise<{ kind: string }>}
 */
/**
 * Sends one email. `attachments` (optional): [{ filename, content, contentType }] — used by "Email report" (D-136).
 */
export async function sendMail({ to, subject, text, html, devNote, attachments }) {
  const transport = await currentTransport();

  if (transport.kind === 'memory') {
    sentMail.push({ to, subject, text, html, attachments });
    return { kind: transport.kind };
  }

  if (transport.kind === 'file') {
    const info = await fileTransporter.sendMail({ from: env.mail.from, to, subject, text, html, attachments });
    await mkdir(MAIL_DIR, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const fileName = `${stamp}-${to.replace(/[^a-z0-9@._-]/gi, '_')}.eml`;
    await writeFile(path.join(MAIL_DIR, fileName), info.message);
    logger.info(`Email to ${to} saved to server/.mail/${fileName}${devNote ? `\n    ${devNote}` : ''}`);
    return { kind: transport.kind };
  }

  const info = await transport.transporter.sendMail({ from: transport.from, to, subject, text, html, attachments });
  logger.info({ messageId: info.messageId }, `Email sent to ${to}`);
  return { kind: transport.kind };
}
