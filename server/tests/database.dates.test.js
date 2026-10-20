import { QueryTypes } from 'sequelize';
import { describe, expect, it } from 'vitest';
import { sequelize } from '../src/database/models/index.js';

/**
 * Instants in hand-written SQL are written as UTC with milliseconds (database/index.js) — whatever the time zone
 * of the computer (India on the VPS and the laptops, UTC in CI), on MariaDB and MySQL 8.
 */
describe('instants in hand-written SQL', () => {
  const asOf = new Date('2026-10-20T10:05:03.900Z');
  const select = (sql, replacements) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT });

  it('are written in UTC with their milliseconds, also in IN lists and positional replacements', async () => {
    const [named] = await select('SELECT CAST(:asOf AS CHAR) AS written', { asOf });
    expect(named.written).toBe('2026-10-20 10:05:03.900');
    const [list] = await select('SELECT CAST(:at AS CHAR) IN (:list) AS found', {
      at: asOf,
      list: [new Date('2026-01-01T00:00:00Z'), asOf],
    });
    expect(Number(list.found)).toBe(1);
    const [positional] = await select('SELECT CAST(? AS CHAR) AS written', [asOf]);
    expect(positional.written).toBe('2026-10-20 10:05:03.900');
  });

  it('compare correctly with stored instants of the same second', async () => {
    const [row] = await select(
      `SELECT CAST('2026-10-20 10:05:03.200' AS DATETIME(3)) <= :asOf AS createdBefore,
              CAST('2026-10-20 10:05:03.950' AS DATETIME(3)) <= :asOf AS createdAfter`,
      { asOf },
    );
    expect(Number(row.createdBefore)).toBe(1); // was 0: the value was cut to 10:05:03
    expect(Number(row.createdAfter)).toBe(0);
  });

  it('leave other values alone', async () => {
    const [row] = await select('SELECT :text AS text, :n AS n, :nothing AS nothing', {
      text: 'plain',
      n: 7,
      nothing: null,
    });
    expect(row).toEqual({ text: 'plain', n: 7, nothing: null });
  });
});
