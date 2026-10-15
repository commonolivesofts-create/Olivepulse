import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';

const databaseUp = async () => ({ latencyMs: 3 });
const databaseDown = async () => {
  throw new Error('connect ECONNREFUSED 127.0.0.1:3306');
};

function buildApp(checkDatabase = databaseUp) {
  return createApp({ clientOrigin: 'http://localhost:5173', checkDatabase });
}

describe('GET /api/v1/health', () => {
  it('returns 200 with the success envelope', async () => {
    const res = await request(buildApp()).get('/api/v1/health');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ok');
    expect(res.headers['x-request-id']).toBeTruthy();
  });

  it('does not depend on the database', async () => {
    const res = await request(buildApp(databaseDown)).get('/api/v1/health');

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('ok');
  });
});

describe('GET /api/v1/ready', () => {
  it('returns 200 when the database is up', async () => {
    const res = await request(buildApp()).get('/api/v1/ready');

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      success: true,
      data: { status: 'ready', database: { status: 'up', latencyMs: 3 } },
    });
  });

  it('returns 503 in the error format when the database is down, without leaking details', async () => {
    const res = await request(buildApp(databaseDown)).get('/api/v1/ready');

    expect(res.status).toBe(503);
    expect(res.body).toEqual({
      success: false,
      error: { code: 'DATABASE_UNAVAILABLE', message: 'The database is not reachable' },
      requestId: res.headers['x-request-id'],
    });
    expect(JSON.stringify(res.body)).not.toContain('ECONNREFUSED');
  });
});

describe('error handling', () => {
  it('returns 404 in the error format for unknown routes', async () => {
    const res = await request(buildApp()).get('/api/v1/does-not-exist');

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(res.body.requestId).toBe(res.headers['x-request-id']);
  });

  it('returns 400 for malformed JSON bodies', async () => {
    const res = await request(buildApp())
      .post('/api/v1/health')
      .set('Content-Type', 'application/json')
      .send('{"broken":');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_JSON');
  });
});
