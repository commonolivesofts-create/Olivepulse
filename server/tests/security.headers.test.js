import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { ORIGIN, buildApp, createPerson, newAgent, resetData, PASSWORD } from './helpers.js';

/** 5D-2 (D-89): headers, cookies, limits and CORS of the API, as spec 10.1 asks. */
const app = buildApp();

beforeEach(async () => {
  await resetData();
});

describe('API security headers', () => {
  it('sends the protective headers and hides the server software', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
    expect(res.headers['content-security-policy']).toContain("frame-ancestors 'self'");
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    expect(res.headers['strict-transport-security']).toMatch(/max-age=\d+/);
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('answers unknown addresses with the normal error envelope, without details', async () => {
    const res = await request(app).get('/api/v1/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ success: false, error: { code: 'NOT_FOUND' } });
    expect(JSON.stringify(res.body)).not.toMatch(/at .*\.js|stack/i);
  });
});

describe('cookies', () => {
  it('keeps the session cookie away from scripts and other sites', async () => {
    const person = await createPerson({ role: 'EMPLOYEE' });
    const { agent, csrfToken } = await newAgent(app);
    const res = await agent
      .post('/api/v1/auth/login')
      .set('Origin', ORIGIN)
      .set('X-CSRF-Token', csrfToken)
      .send({ email: person.user.email, password: PASSWORD });
    const session = res.headers['set-cookie'].find((c) => c.startsWith('op_session='));
    expect(session).toMatch(/HttpOnly/);
    expect(session).toMatch(/SameSite=Lax/);
    expect(session).toMatch(/Path=\//);
    // Secure is switched on by NODE_ENV=production (env.js), which tests cannot change; checked in the review.
  });
});

describe('limits and CORS', () => {
  it('refuses request bodies over 1 MB', async () => {
    const { agent, csrfToken } = await newAgent(app);
    const res = await agent
      .post('/api/v1/auth/login')
      .set('Origin', ORIGIN)
      .set('X-CSRF-Token', csrfToken)
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ email: 'a@example.com', password: 'x'.repeat(1.1 * 1024 * 1024) }));
    expect(res.status).toBe(413);
  });

  it('only allows the own web app to read answers from another address', async () => {
    const own = await request(app).get('/api/v1/health').set('Origin', ORIGIN);
    expect(own.headers['access-control-allow-origin']).toBe(ORIGIN);
    const other = await request(app).get('/api/v1/health').set('Origin', 'https://evil.example');
    // The answer names only our own web app, so the browser will not let evil.example read it.
    expect(other.headers['access-control-allow-origin']).not.toBe('https://evil.example');
    expect(other.headers['access-control-allow-origin']).toBe(ORIGIN);
  });

  it('refuses changes coming from another site, even with a token', async () => {
    const { agent, csrfToken } = await newAgent(app);
    const res = await agent
      .post('/api/v1/auth/login')
      .set('Origin', 'https://evil.example')
      .set('X-CSRF-Token', csrfToken)
      .send({ email: 'a@example.com', password: 'x' });
    expect(res.body.error.code).toBe('CSRF_INVALID');
  });
});
