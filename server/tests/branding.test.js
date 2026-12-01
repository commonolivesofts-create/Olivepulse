import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { AuditLog } from '../src/database/models/index.js';
import { contrastWithWhite } from '../src/modules/system/branding.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

/** Company colour: public read, admin change with a readability check, audited. */
const app = buildApp();
let c;
let admin;

beforeEach(async () => {
  await resetData();
  c = await createCompany();
  admin = await signIn(app, { user: c.admin.user });
});

describe('company colour', () => {
  it('is readable before sign-in and starts as the design default', async () => {
    const res = await request(app).get('/api/v1/branding');
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ preset: 'DEFAULT', color: null });
  });

  it('an admin saves a preset or a readable custom colour; a light colour is refused; changes are audited', async () => {
    expect((await send(admin, 'put', '/api/v1/admin/settings/branding').send({ preset: 'NAVY' })).status).toBe(200);
    expect((await request(app).get('/api/v1/branding')).body.data).toEqual({ preset: 'NAVY', color: null });

    const light = await send(admin, 'put', '/api/v1/admin/settings/branding').send({
      preset: 'CUSTOM',
      color: '#FDE68A',
    });
    expect(light.status).toBe(400);
    const dark = await send(admin, 'put', '/api/v1/admin/settings/branding').send({
      preset: 'CUSTOM',
      color: '#0b5394',
    });
    expect(dark.status).toBe(200);
    expect(dark.body.data).toMatchObject({ preset: 'CUSTOM', color: '#0B5394' });
    expect(await AuditLog.count({ where: { action: 'SETTING_CHANGED', resourceId: 'ui.brand_color' } })).toBe(2);
  });

  it('only people who may configure settings can change it', async () => {
    const me = await signIn(app, { user: c.report.user });
    expect((await send(me, 'put', '/api/v1/admin/settings/branding').send({ preset: 'PLUM' })).status).toBe(403);
  });

  it('measures contrast like WCAG', () => {
    expect(contrastWithWhite('#000000')).toBeCloseTo(21, 0);
    expect(contrastWithWhite('#1E3A8A')).toBeGreaterThan(4.5);
    expect(contrastWithWhite('#FDE68A')).toBeLessThan(4.5);
  });
});
