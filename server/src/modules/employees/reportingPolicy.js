import { SystemSetting } from '../../database/models/index.js';

export const DEFAULT_REQUIRED_KEY = 'daily_reporting.default_required';

/** The company-wide default: are employees with override INHERIT required to submit daily reports? */
export async function getCompanyDailyReportingDefault({ transaction } = {}) {
  const setting = await SystemSetting.findByPk(DEFAULT_REQUIRED_KEY, { transaction });
  return setting ? Boolean(setting.valueJson) : true;
}

/**
 * The effective daily-report requirement for an employee (DAY-002):
 * REQUIRED / EXEMPT override the company default; INHERIT follows it.
 * @param {'INHERIT'|'REQUIRED'|'EXEMPT'} override
 * @param {boolean} companyDefault
 */
export function effectiveRequirement(override, companyDefault) {
  if (override === 'REQUIRED') return { override, companyDefault, required: true, source: 'OVERRIDE' };
  if (override === 'EXEMPT') return { override, companyDefault, required: false, source: 'OVERRIDE' };
  return { override: 'INHERIT', companyDefault, required: companyDefault, source: 'COMPANY_DEFAULT' };
}
