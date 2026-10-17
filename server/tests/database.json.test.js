import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { QueryTypes } from 'sequelize';
import { sequelize, SystemSetting } from '../src/database/models/index.js';
import { readJsonValue, rememberServerVersion } from '../src/database/jsonValue.js';
import { SQL_MODE } from '../src/database/index.js';
import { buildApp, createPerson, resetData, send, signIn } from './helpers.js';

const app = buildApp();

/**
 * JSON columns read back the same on MariaDB (local) and MySQL 8 (CI, production). Before this fix a JSON value
 * that is itself a string — the reporting cutoff "09:00" — was decoded twice on MySQL 8 and the API answered 500
 * (found by the browser tests in CI, 5D-3). Every kind of JSON value is checked here on the real database.
 */
const VALUES = {
  text: '09:00',
  textLikeNumber: '42',
  number: 30,
  zero: 0,
  yes: true,
  no: false,
  nothing: null,
  list: [1, 'two', { three: 3 }],
  object: { cutoffTime: '09:00', nested: { ok: true } },
};
const key = (name) => `test.json.${name}`;

describe('JSON columns on this database', () => {
  beforeEach(resetData);
  afterAll(() => SystemSetting.destroy({ where: { settingKey: Object.keys(VALUES).map(key) } }));

  it('read back every kind of value unchanged, through the model and through plain SQL', async () => {
    for (const [name, value] of Object.entries(VALUES)) {
      await sequelize.query('INSERT INTO system_settings (setting_key, value_json) VALUES (?, ?)', {
        replacements: [key(name), JSON.stringify(value)],
      });
    }
    for (const [name, value] of Object.entries(VALUES)) {
      const row = await SystemSetting.findByPk(key(name));
      expect(row.valueJson, `model: ${name}`).toEqual(value);
      const [plain] = await sequelize.query('SELECT value_json FROM system_settings WHERE setting_key = ?', {
        replacements: [key(name)],
        type: QueryTypes.SELECT,
      });
      expect(readJsonValue(plain.value_json), `plain SQL: ${name}`).toEqual(value);
    }
  });

  it('saves a change made inside a JSON value (a used recovery code) — the second MySQL 8 difference', async () => {
    await SystemSetting.create({
      settingKey: key('object'),
      valueJson: { codes: [{ usedAt: null }, { usedAt: null }] },
    });
    const row = await SystemSetting.findByPk(key('object'));
    const value = row.valueJson;
    value.codes[0].usedAt = '2026-10-17T00:00:00.000Z';
    // Changing the value read from the model must not change the model itself (MariaDB never did).
    expect(row.valueJson.codes[0].usedAt).toBeNull();
    await row.update({ valueJson: value });
    expect((await SystemSetting.findByPk(key('object'))).valueJson.codes[0].usedAt).toBe('2026-10-17T00:00:00.000Z');
  });

  it('saves and shows a reporting cutoff time (a JSON string) — the 5D-3 CI failure', async () => {
    const admin = await signIn(app, { user: (await createPerson({ role: 'ADMIN' })).user });
    const saved = await send(admin, 'put', '/api/v1/admin/settings/reporting-policy').send({
      cutoffTime: '09:00',
      graceMinutes: 0,
    });
    expect(saved.status).toBe(200);
    expect(saved.body.data.cutoffTime).toBe('09:00');
    const shown = await send(admin, 'get', '/api/v1/admin/settings/reporting-policy');
    expect(shown.status).toBe(200);
    expect(shown.body.data).toMatchObject({ cutoffTime: '09:00', graceMinutes: 0 });
  });

  it("uses MySQL 8's strict SQL mode on every connection, also on MariaDB", async () => {
    const [{ mode }] = await sequelize.query('SELECT @@SESSION.sql_mode AS mode', { type: QueryTypes.SELECT });
    for (const part of SQL_MODE.split(',')) expect(mode.split(',')).toContain(part);
  });
});

describe('the JSON reading rule for both databases', () => {
  afterAll(async () => {
    // Back to the database these tests really use.
    const [{ version }] = await sequelize.query('SELECT VERSION() AS version', { type: QueryTypes.SELECT });
    rememberServerVersion(version);
  });

  it('MariaDB returns JSON text, which is decoded once', () => {
    rememberServerVersion('10.4.32-MariaDB');
    expect(readJsonValue('"09:00"')).toBe('09:00');
    expect(readJsonValue('{"a":1}')).toEqual({ a: 1 });
    expect(readJsonValue('30')).toBe(30);
    expect(readJsonValue(null)).toBeNull();
  });

  it('MySQL 8 returns decoded values, which are never decoded again', () => {
    rememberServerVersion('8.4.11');
    expect(readJsonValue('09:00')).toBe('09:00');
    expect(readJsonValue('42')).toBe('42');
    expect(readJsonValue({ a: 1 })).toEqual({ a: 1 });
    expect(readJsonValue(30)).toBe(30);
    expect(readJsonValue(null)).toBeNull();
  });
});
