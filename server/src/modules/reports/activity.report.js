import { User } from '../../database/models/index.js';
import { AppError } from '../../utils/AppError.js';
import { findAuditPage } from '../audit/audit.module.js';
import { getCalendar } from '../dailyReports/policy.service.js';
import { MAX_EXPORT_ROWS, csvDateTime } from './csv.js';
import { resolvePeriod } from './period.js';

/**
 * Activity/audit report (6.2, D-84): the audit log for a period, by employee, task, project and event type,
 * with actor, old/new value, time and reason. Admin only (audit.view). The audit log can be very large, so
 * unlike the other reports it is paged by the database (newest first) and the CSV reads at most
 * MAX_EXPORT_ROWS + 1 rows to know whether it is too large.
 */

const json = (value) => (value === null || value === undefined ? '' : JSON.stringify(value));

/** The audit filters for a report query; `period` gives the time range in the company time zone. */
async function auditFilters(query) {
  const calendar = await getCalendar();
  const period = resolvePeriod(calendar ?? { timezone: 'UTC' }, query);
  const filters = { action: query.action, from: period.startAt, to: period.endAt, employeeId: query.employeeId };
  if (query.taskId) Object.assign(filters, { resourceType: 'task', resourceId: String(query.taskId) });
  else if (query.projectId) Object.assign(filters, { resourceType: 'project', resourceId: String(query.projectId) });
  if (query.actorEmployeeId) {
    const actor = await User.findOne({ where: { employeeId: query.actorEmployeeId }, attributes: ['id'] });
    filters.actorUserId = actor ? actor.id : -1; // someone without a login has done nothing
  }
  return { filters, period, timeZone: calendar?.timezone ?? 'UTC' };
}

export async function activityPage(query) {
  const { filters, period } = await auditFilters(query);
  const { items, meta } = await findAuditPage({ ...filters, page: query.page, limit: query.limit });
  return { period, items, meta };
}

export const ACTIVITY_COLUMNS = (timeZone) => [
  { header: 'Time', value: (r) => csvDateTime(r.createdAt, timeZone) },
  { header: 'Event', value: (r) => r.action },
  { header: 'Done by', value: (r) => r.actor?.name ?? r.actor?.email ?? 'System' },
  { header: 'Record type', value: (r) => r.resource.type },
  { header: 'Record', value: (r) => r.resource.label ?? r.resource.id ?? '' },
  { header: 'Before', value: (r) => json(r.oldValue) },
  { header: 'After', value: (r) => json(r.newValue) },
  { header: 'Reason', value: (r) => r.reason ?? '' },
  { header: 'Request ID', value: (r) => r.requestId ?? '' },
];

/** Every row for the CSV (newest first), or EXPORT_TOO_LARGE. */
export async function activityRows(query) {
  const { filters, period, timeZone } = await auditFilters(query);
  const { items } = await findAuditPage({ ...filters, page: 1, limit: MAX_EXPORT_ROWS + 1 });
  if (items.length > MAX_EXPORT_ROWS) {
    throw new AppError(
      400,
      'EXPORT_TOO_LARGE',
      `This download would have more than ${MAX_EXPORT_ROWS} rows. Choose a shorter period or an event type.`,
    );
  }
  return { period, items, columns: ACTIVITY_COLUMNS(timeZone), filename: `activity_${period.from}_${period.to}.csv` };
}
