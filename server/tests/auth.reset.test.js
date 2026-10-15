import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuditLog, PasswordResetToken } from '../src/database/models/index.js';
import { hashToken } from '../src/services/token.service.js';
import {
  ORIGIN,
  buildApp,
  createPerson,
  newAgent,
  resetData,
  sentMail,
  signIn,
  tokenFromLastEmail,
} from './helpers.js';

const NEW_PASSWORD = 'Fresh-Reset-Passphrase-31';
// A fresh app per test, so rate-limit counters from one test do not affect the next.
let app;

async function post(path, body) {
  const { agent, csrfToken } = await newAgent(app);
  return agent.post(path).set('Origin', ORIGIN).set('X-CSRF-Token', csrfToken).send(body);
}

describe('forgot / reset password (AUTH-002, AC-13)', () => {
  beforeEach(async () => {
    await resetData();
    app = buildApp();
  });

  it('answers the same way for known and unknown emails', async () => {
    const { user } = await createPerson();
    const known = await post('/api/v1/auth/forgot-password', { email: user.email });
    const unknown = await post('/api/v1/auth/forgot-password', { email: 'nobody@example.com' });

    expect(known.status).toBe(200);
    expect(unknown.status).toBe(200);
    expect(known.body.message).toBe(unknown.body.message);

    await vi.waitFor(() => expect(sentMail).toHaveLength(1));
    expect(sentMail[0].to).toBe(user.email);
    expect(sentMail[0].subject).not.toContain(user.email);
  });

  it('stores only a hash; the link works once and signs out every device', async () => {
    const { user } = await createPerson();
    const session = await signIn(app, { user });
    await post('/api/v1/auth/forgot-password', { email: user.email });
    await vi.waitFor(() => expect(sentMail).toHaveLength(1));
    const token = tokenFromLastEmail();

    const stored = await PasswordResetToken.findOne({ where: { userId: user.id } });
    expect(stored.tokenHash).toBe(hashToken(token));
    expect(stored.tokenHash).not.toBe(token);

    expect((await post('/api/v1/auth/reset-password', { token, password: NEW_PASSWORD })).status).toBe(200);
    expect((await session.agent.get('/api/v1/auth/me')).status).toBe(401);
    await expect(signIn(app, { user, password: NEW_PASSWORD })).resolves.toBeTruthy();

    const reused = await post('/api/v1/auth/reset-password', { token, password: 'Another-Passphrase-77' });
    expect(reused.status).toBe(400);
    expect(reused.body.error.code).toBe('INVALID_TOKEN');
    expect(await AuditLog.count({ where: { action: 'PASSWORD_RESET_COMPLETED' } })).toBe(1);
  });

  it('rejects an expired link and a weak password', async () => {
    const { user } = await createPerson();
    await post('/api/v1/auth/forgot-password', { email: user.email });
    await vi.waitFor(() => expect(sentMail).toHaveLength(1));
    const token = tokenFromLastEmail();

    const weak = await post('/api/v1/auth/reset-password', { token, password: 'short' });
    expect(weak.status).toBe(400);
    expect(weak.body.error.code).toBe('VALIDATION_ERROR');

    await PasswordResetToken.update({ expiresAt: new Date(Date.now() - 1000) }, { where: { userId: user.id } });
    const expired = await post('/api/v1/auth/reset-password', { token, password: NEW_PASSWORD });
    expect(expired.status).toBe(400);
    expect(expired.body.error.code).toBe('INVALID_TOKEN');
  });

  it('sends nothing to invited or disabled accounts, and does not flood an inbox', async () => {
    const invited = await createPerson({ password: null });
    const disabled = await createPerson({ userStatus: 'DISABLED' });
    const active = await createPerson();

    await post('/api/v1/auth/forgot-password', { email: invited.user.email });
    await post('/api/v1/auth/forgot-password', { email: disabled.user.email });
    await post('/api/v1/auth/forgot-password', { email: active.user.email });
    await post('/api/v1/auth/forgot-password', { email: active.user.email });

    await vi.waitFor(() => expect(sentMail.length).toBeGreaterThanOrEqual(1));
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(sentMail.map((m) => m.to)).toEqual([active.user.email]);
  });

  it('limits repeated requests', async () => {
    const limitedApp = buildApp({ rateLimits: { forgotPassword: 2 } });
    const { agent, csrfToken } = await newAgent(limitedApp);
    const ask = () =>
      agent
        .post('/api/v1/auth/forgot-password')
        .set('Origin', ORIGIN)
        .set('X-CSRF-Token', csrfToken)
        .send({ email: 'x@example.com' });
    await ask();
    await ask();
    expect((await ask()).status).toBe(429);
  });
});
