import { beforeEach, describe, expect, it } from 'vitest';
import { AuditLog, UserMfa } from '../src/database/models/index.js';
import { findAccount, resetMfa, MfaResetError } from '../src/scripts/mfa-reset.js';
import { base32Encode, codeForStep, stepAt, verifyCode } from '../src/services/totp.js';
import {
  ORIGIN,
  PASSWORD,
  buildApp,
  createCompany,
  createPerson,
  newAgent,
  resetData,
  send,
  sentMail,
  signIn,
} from './helpers.js';

/**
 * Stage 5D-1: two-step sign-in with an authenticator app for Admins (D-90) — codes, set-up, sign-in,
 * recovery codes, turning off, removal by another Admin and the emergency server command.
 */
const app = buildApp({ rateLimits: { mfa: 50 } });
let c;

beforeEach(async () => {
  await resetData();
  c = await createCompany();
});

const reauth = async (session) =>
  (await send(session, 'post', '/api/v1/auth/reauth').send({ password: PASSWORD })).body.data.reauthToken;
const secretOf = (setup) => setup.secret.replace(/\s/g, '');
// The next step's code: the set-up already used the current one, and a code never works twice.
const nextCode = (secret, offset = 1) => codeForStep(secret, stepAt() + offset);

/** Turns two-step sign-in on for a person and returns the secret and the recovery codes. */
async function turnOn(person) {
  const session = await signIn(app, { user: person.user });
  const token = await reauth(session);
  const setup = (await send(session, 'post', '/api/v1/auth/mfa/setup').set('X-Reauth-Token', token)).body.data;
  const secret = secretOf(setup);
  const confirmed = await send(session, 'post', '/api/v1/auth/mfa/confirm').send({
    code: codeForStep(secret, stepAt()),
  });
  expect(confirmed.status).toBe(200);
  return { session, secret, recoveryCodes: confirmed.body.data.recoveryCodes };
}

/** Password step only: returns the agent and the challenge. */
async function passwordStep(person) {
  const { agent, csrfToken } = await newAgent(app);
  const res = await agent
    .post('/api/v1/auth/login')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', csrfToken)
    .send({ email: person.user.email, password: PASSWORD });
  return { agent, csrfToken, res };
}
const codeStep = ({ agent, csrfToken }, challenge, code) =>
  agent.post('/api/v1/auth/mfa/verify').set('Origin', ORIGIN).set('X-CSRF-Token', csrfToken).send({ challenge, code });

describe('one-time codes (RFC 6238)', () => {
  // The RFC's test secret "12345678901234567890"; its 8-digit answers end in these 6 digits.
  const secret = base32Encode(Buffer.from('12345678901234567890'));
  it('match the RFC test values', () => {
    expect(codeForStep(secret, stepAt(59 * 1000))).toBe('287082');
    expect(codeForStep(secret, stepAt(1111111109 * 1000))).toBe('081804');
    expect(codeForStep(secret, stepAt(1234567890 * 1000))).toBe('005924');
    expect(codeForStep(secret, stepAt(2000000000 * 1000))).toBe('279037');
  });

  it('accept one step of clock difference, never an older or reused step, and only 6 digits', () => {
    const now = 1234567890 * 1000;
    const step = stepAt(now);
    expect(verifyCode(secret, codeForStep(secret, step - 1), { now })).toBe(step - 1);
    expect(verifyCode(secret, codeForStep(secret, step + 1), { now })).toBe(step + 1);
    expect(verifyCode(secret, codeForStep(secret, step - 2), { now })).toBeNull();
    expect(verifyCode(secret, codeForStep(secret, step), { now, lastUsedStep: step })).toBeNull();
    expect(verifyCode(secret, '12345', { now })).toBeNull();
  });
});

describe('setting up (D-90)', () => {
  it('is for Admins, needs a password confirmation, and stores only encrypted and hashed values', async () => {
    const employee = await signIn(app, { user: c.report.user });
    const employeeToken = await reauth(employee); // get the token before starting the next request
    expect((await send(employee, 'post', '/api/v1/auth/mfa/setup').set('X-Reauth-Token', employeeToken)).status).toBe(
      403,
    );

    const admin = await signIn(app, { user: c.admin.user });
    expect((await send(admin, 'post', '/api/v1/auth/mfa/setup')).body.error.code).toBe('REAUTH_REQUIRED');
    const token = await reauth(admin);
    const setup = await send(admin, 'post', '/api/v1/auth/mfa/setup').set('X-Reauth-Token', token);
    expect(setup.status).toBe(200);
    expect(setup.body.data.qrSvg).toMatch(/^<svg/);
    expect(setup.body.data.otpauthUrl).toMatch(/^otpauth:\/\/totp\/OlivePulse/);
    const secret = secretOf(setup.body.data);

    // Not on until a first code is confirmed.
    expect((await admin.agent.get('/api/v1/auth/mfa')).body.data).toMatchObject({ available: true, enabled: false });
    const wrong = await send(admin, 'post', '/api/v1/auth/mfa/confirm').send({ code: '000000' });
    expect(wrong.body.error.details[0].field).toBe('code');

    sentMail.length = 0;
    const ok = await send(admin, 'post', '/api/v1/auth/mfa/confirm').send({ code: codeForStep(secret, stepAt()) });
    expect(ok.status).toBe(200);
    const codes = ok.body.data.recoveryCodes;
    expect(codes).toHaveLength(10);
    expect(codes[0]).toMatch(/^[A-Z2-7]{5}-[A-Z2-7]{5}$/);
    expect((await admin.agent.get('/api/v1/auth/mfa')).body.data).toMatchObject({
      enabled: true,
      recoveryCodesLeft: 10,
    });

    const row = await UserMfa.findByPk(c.admin.user.id);
    expect(row.secretEncrypted).toMatch(/^v1:/);
    expect(row.secretEncrypted).not.toContain(secret);
    expect(JSON.stringify(row.recoveryCodesJson)).not.toContain(codes[0].replace('-', ''));
    expect(sentMail[0]).toMatchObject({
      to: c.admin.user.email,
      subject: 'Security notice for your OlivePulse account',
    });
    expect(sentMail[0].text).not.toMatch(/[A-Z2-7]{5}-[A-Z2-7]{5}/); // no codes in emails
    expect(await AuditLog.count({ where: { action: 'MFA_ENABLED' } })).toBe(1);
    // Already on: no second set-up.
    expect((await send(admin, 'post', '/api/v1/auth/mfa/setup').set('X-Reauth-Token', token)).status).toBe(409);
  });
});

describe('signing in with two-step sign-in', () => {
  it('asks for a code after the password, and only then creates a session', async () => {
    const { secret } = await turnOn(c.admin);
    const step1 = await passwordStep(c.admin);
    expect(step1.res.body.data).toMatchObject({ mfaRequired: true });
    expect(step1.res.headers['set-cookie']?.some((v) => v.startsWith('op_session'))).toBeFalsy();
    expect((await step1.agent.get('/api/v1/auth/me')).status).toBe(401);
    const { challenge } = step1.res.body.data;

    const wrong = await codeStep(step1, challenge, '123456');
    expect(wrong.body.error.details[0].field).toBe('code');
    expect(await AuditLog.count({ where: { action: 'LOGIN_FAILED' } })).toBe(1);

    const code = nextCode(secret);
    const ok = await codeStep(step1, challenge, code);
    expect(ok.status).toBe(200);
    expect((await step1.agent.get('/api/v1/auth/me')).status).toBe(200);
    const success = await AuditLog.findOne({ where: { action: 'LOGIN_SUCCEEDED' }, order: [['id', 'DESC']] });
    expect(success.newValueJson).toEqual({ secondStep: 'TOTP' });

    // The same code never works twice, not even in a new sign-in.
    const again = await passwordStep(c.admin);
    expect((await codeStep(again, again.res.body.data.challenge, code)).status).toBe(400);
  });

  it('refuses forged or expired challenges', async () => {
    const { secret } = await turnOn(c.admin);
    const step1 = await passwordStep(c.admin);
    const forged = `${c.manager.user.id}${step1.res.body.data.challenge.slice(String(c.admin.user.id).length)}`;
    expect((await codeStep(step1, forged, nextCode(secret))).body.error.code).toBe('MFA_CHALLENGE_EXPIRED');
    const [userId, , nonce, signature] = step1.res.body.data.challenge.split('.');
    const expired = [userId, Date.now() - 1000, nonce, signature].join('.');
    expect((await codeStep(step1, expired, nextCode(secret))).body.error.code).toBe('MFA_CHALLENGE_EXPIRED');
  });

  it('accepts each recovery code once, and tells the person by email', async () => {
    const { recoveryCodes } = await turnOn(c.admin);
    sentMail.length = 0;
    const step1 = await passwordStep(c.admin);
    const ok = await codeStep(step1, step1.res.body.data.challenge, recoveryCodes[3].toLowerCase());
    expect(ok.status).toBe(200);
    expect(sentMail).toHaveLength(1);
    expect(await AuditLog.count({ where: { action: 'MFA_RECOVERY_CODE_USED' } })).toBe(1);
    const status = (await step1.agent.get('/api/v1/auth/mfa')).body.data;
    expect(status.recoveryCodesLeft).toBe(9);

    const again = await passwordStep(c.admin);
    expect((await codeStep(again, again.res.body.data.challenge, recoveryCodes[3])).status).toBe(400);
  });

  it('limits wrong codes', async () => {
    const limited = buildApp({ rateLimits: { mfa: 3 } });
    await turnOn(c.admin);
    const { agent, csrfToken } = await newAgent(limited);
    const login = await agent
      .post('/api/v1/auth/login')
      .set('Origin', ORIGIN)
      .set('X-CSRF-Token', csrfToken)
      .send({ email: c.admin.user.email, password: PASSWORD });
    const challenge = login.body.data.challenge;
    const tryCode = () =>
      agent
        .post('/api/v1/auth/mfa/verify')
        .set('Origin', ORIGIN)
        .set('X-CSRF-Token', csrfToken)
        .send({ challenge, code: '000000' });
    for (let i = 0; i < 3; i += 1) expect((await tryCode()).status).toBe(400);
    expect((await tryCode()).status).toBe(429);
  });

  it('does not change sign-in for people without it', async () => {
    await turnOn(c.admin);
    const manager = await signIn(app, { user: c.manager.user }); // throws if a code were asked
    expect(manager.me.user.id).toBe(Number(c.manager.user.id));
  });
});

describe('turning off and new recovery codes', () => {
  it('needs a password confirmation and a code', async () => {
    const { session, secret } = await turnOn(c.admin);
    expect(
      (await send(session, 'post', '/api/v1/auth/mfa/disable').send({ code: nextCode(secret) })).body.error.code,
    ).toBe('REAUTH_REQUIRED');
    const token = await reauth(session);

    const replaced = await send(session, 'post', '/api/v1/auth/mfa/recovery-codes')
      .set('X-Reauth-Token', token)
      .send({ code: nextCode(secret) });
    expect(replaced.body.data.recoveryCodes).toHaveLength(10);

    const wrong = await send(session, 'post', '/api/v1/auth/mfa/disable')
      .set('X-Reauth-Token', token)
      .send({ code: '000000' });
    expect(wrong.status).toBe(400);
    // The new recovery codes work to turn it off.
    const off = await send(session, 'post', '/api/v1/auth/mfa/disable')
      .set('X-Reauth-Token', token)
      .send({ code: replaced.body.data.recoveryCodes[0] });
    expect(off.status).toBe(200);
    expect(await UserMfa.count()).toBe(0);
    await signIn(app, { user: c.admin.user }); // password only again
  });
});

describe('removing it for someone else', () => {
  it('lets another Admin remove it with a password confirmation — never for themselves, never non-Admins', async () => {
    const second = await createPerson({ role: 'ADMIN' });
    await turnOn(second);
    const admin = await signIn(app, { user: c.admin.user });
    const url = `/api/v1/employees/${second.employee.id}/mfa`;
    expect((await admin.agent.get(url)).body.data.enabled).toBe(true);

    const manager = await signIn(app, { user: c.manager.user });
    const managerToken = await reauth(manager);
    expect((await send(manager, 'delete', url).set('X-Reauth-Token', managerToken)).status).toBe(403);
    expect((await send(admin, 'delete', url)).body.error.code).toBe('REAUTH_REQUIRED');

    sentMail.length = 0;
    const token = await reauth(admin);
    const removed = await send(admin, 'delete', url).set('X-Reauth-Token', token).send({ reason: 'Lost phone' });
    expect(removed.status).toBe(200);
    expect(removed.body.data.removed).toBe(true);
    expect(sentMail.map((m) => m.to)).toEqual([second.user.email]);
    expect(await AuditLog.findOne({ where: { action: 'MFA_REMOVED_BY_ADMIN' } })).toMatchObject({
      reason: 'Lost phone',
    });
    await signIn(app, { user: second.user }); // password only again

    await turnOn(c.admin);
    const self = await send(admin, 'delete', `/api/v1/employees/${c.admin.employee.id}/mfa`).set(
      'X-Reauth-Token',
      token,
    );
    expect(self.body.error.code).toBe('NOT_FOR_YOURSELF');
  });
});

describe('emergency server command (npm run mfa:reset)', () => {
  it('removes it for one email, records it without an actor and emails the person', async () => {
    await turnOn(c.admin);
    await expect(findAccount('nobody@example.com')).rejects.toBeInstanceOf(MfaResetError);
    await expect(resetMfa(c.manager.user.email)).rejects.toThrow(/does not use two-step sign-in/);

    sentMail.length = 0;
    const result = await resetMfa(c.admin.user.email.toUpperCase());
    expect(result.email).toBe(c.admin.user.email);
    expect(await UserMfa.count()).toBe(0);
    const audit = await AuditLog.findOne({ where: { action: 'MFA_RESET_ON_SERVER' } });
    expect(audit.actorUserId).toBeNull();
    expect(audit.reason).toMatch(/npm run mfa:reset/);
    expect(sentMail.map((m) => m.to)).toEqual([c.admin.user.email]);
    await signIn(app, { user: c.admin.user });
  });
});
