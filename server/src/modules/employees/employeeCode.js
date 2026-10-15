import { QueryTypes } from 'sequelize';
import { sequelize } from '../../database/models/index.js';

const PREFIX = 'EMP-';

/**
 * Suggests the next employee code: EMP-0001, EMP-0002, ... (decision D-18).
 * Looks at the highest existing EMP-#### code, so codes are never reused.
 * @param {{ transaction?: import('sequelize').Transaction }} [options]
 */
export async function nextEmployeeCode({ transaction } = {}) {
  const [row] = await sequelize.query(
    `SELECT MAX(CAST(SUBSTRING(employee_code, :start) AS UNSIGNED)) AS highest
     FROM employees
     WHERE employee_code REGEXP '^EMP-[0-9]+$'`,
    { replacements: { start: PREFIX.length + 1 }, type: QueryTypes.SELECT, transaction },
  );
  const next = Number(row?.highest ?? 0) + 1;
  return `${PREFIX}${String(next).padStart(4, '0')}`;
}
