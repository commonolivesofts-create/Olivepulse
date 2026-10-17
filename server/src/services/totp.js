import { createHmac, randomBytes } from 'node:crypto';

/**
 * Time-based one-time codes (RFC 6238, "TOTP"), as used by Microsoft Authenticator, Google Authenticator and
 * similar apps: a 6-digit code that changes every 30 seconds, made from a shared secret and the clock.
 * Built on Node's crypto — no library. SHA-1, 6 digits and 30 seconds are what every app supports.
 */

export const STEP_SECONDS = 30;
const DIGITS = 6;
/** Codes from one step before or after are accepted too, for a phone clock that is a little off. */
const WINDOW = 1;
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; // base32 (RFC 4648)

export function base32Encode(buffer) {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(text) {
  const clean = text.replace(/[\s=-]/g, '').toUpperCase();
  let bits = 0;
  let value = 0;
  const out = [];
  for (const ch of clean) {
    const index = ALPHABET.indexOf(ch);
    if (index === -1) throw new Error('Not a base32 text');
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** A new random secret (20 bytes = 160 bits, as RFC 4226 recommends), as base32 text for the app. */
export const generateSecret = () => base32Encode(randomBytes(20));

export const stepAt = (now = Date.now()) => Math.floor(now / 1000 / STEP_SECONDS);

/** The code for one 30-second step. */
export function codeForStep(secretBase32, step) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hmac = createHmac('sha1', base32Decode(secretBase32)).update(counter).digest();
  const offset = hmac[hmac.length - 1] & 15;
  const number = (hmac.readUInt32BE(offset) & 0x7fffffff) % 10 ** DIGITS;
  return String(number).padStart(DIGITS, '0');
}

/**
 * Checks a code. Returns the step it belongs to, or null. A step at or before `lastUsedStep` is refused, so a
 * code that was already used (or an older one) cannot be used again.
 */
export function verifyCode(secretBase32, code, { now = Date.now(), lastUsedStep = null } = {}) {
  const clean = String(code ?? '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(clean)) return null;
  const current = stepAt(now);
  for (let step = current - WINDOW; step <= current + WINDOW; step += 1) {
    if (lastUsedStep !== null && step <= Number(lastUsedStep)) continue;
    if (codeForStep(secretBase32, step) === clean) return step;
  }
  return null;
}

/** The link an authenticator app reads from the QR code. */
export function otpauthUrl({ secret, account, issuer = 'OlivePulse' }) {
  const label = encodeURIComponent(`${issuer}:${account}`);
  const params = new URLSearchParams({
    secret,
    issuer,
    algorithm: 'SHA1',
    digits: String(DIGITS),
    period: String(STEP_SECONDS),
  });
  return `otpauth://totp/${label}?${params}`;
}
