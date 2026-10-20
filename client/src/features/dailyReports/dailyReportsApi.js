import { apiRequest, apiUrl } from '../../services/apiClient.js';
import { reauthHeader } from '../auth/reauthStore.js';

const toQuery = (params) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, value);
  }
  const text = search.toString();
  return text ? `?${text}` : '';
};

// My reports
export const fetchMyDays = (params, signal) => apiRequest(`/daily-reports/days${toQuery(params)}`, { signal });
export const fetchMyDay = (date, signal) => apiRequest(`/daily-reports/days/${date}`, { signal });
export const saveMyDay = (date, body) => apiRequest(`/daily-reports/days/${date}`, { method: 'PUT', body });
export const submitMyDay = (date, body) => apiRequest(`/daily-reports/days/${date}/submit`, { method: 'POST', body });
export const fetchReport = (id, signal) => apiRequest(`/daily-reports/${id}`, { signal });
export const fetchReportTaskOptions = (signal) => apiRequest('/daily-reports/task-options', { signal });

// Attachments (D-103): added to your own report of a date, opened and removed by report id.
export function uploadReportFile(date, file) {
  const form = new FormData();
  form.append('file', file);
  return apiRequest(`/daily-reports/days/${date}/attachments`, { method: 'POST', body: form });
}
export const removeReportFile = (reportId, fileId, reason) =>
  apiRequest(`/daily-reports/${reportId}/attachments/${fileId}`, { method: 'DELETE', body: reason ? { reason } : {} });
export const reportFileUrl = (reportId, fileId) => apiUrl(`/daily-reports/${reportId}/attachments/${fileId}/download`);

// Excused days
export const listExceptions = (params, signal) => apiRequest(`/daily-reports/exceptions${toQuery(params)}`, { signal });
export const addExceptions = (body) => apiRequest('/daily-reports/exceptions', { method: 'POST', body });
export const removeException = (id) => apiRequest(`/daily-reports/exceptions/${id}`, { method: 'DELETE' });

// Settings and calendar
export const fetchReportingPolicy = (signal) => apiRequest('/admin/settings/reporting-policy', { signal });
export const saveReportingPolicy = (body) => apiRequest('/admin/settings/reporting-policy', { method: 'PUT', body });
export const fetchWorkCalendar = (signal) => apiRequest('/admin/work-calendar', { signal });
export const saveWorkCalendar = (body) => apiRequest('/admin/work-calendar', { method: 'PUT', body });
export const addHoliday = (body) => apiRequest('/admin/work-calendar/holidays', { method: 'POST', body });
export const removeHoliday = (id) => apiRequest(`/admin/work-calendar/holidays/${id}`, { method: 'DELETE' });

// Team oversight (4B)
export const fetchTeamDay = (params, signal) => apiRequest(`/daily-reports/team/day${toQuery(params)}`, { signal });
export const fetchTeamPeriod = (params, signal) =>
  apiRequest(`/daily-reports/team/period${toQuery(params)}`, { signal });
export const fetchTeamSummary = (signal) => apiRequest('/daily-reports/team/summary', { signal });
export const fetchPersonDays = (employeeId, params, signal) =>
  apiRequest(`/daily-reports/people/${employeeId}/days${toQuery(params)}`, { signal });
export const fetchAuthorTaskOptions = (id, signal) => apiRequest(`/daily-reports/${id}/task-options`, { signal });
export const correctReport = (id, body) => apiRequest(`/daily-reports/${id}/correct`, { method: 'PATCH', body });

// Saved finished days (4E, D-72, D-73) — Admin only
export const fetchSavedDays = (signal) => apiRequest('/admin/compliance-days', { signal });
export const previewRecalculation = (params, signal) =>
  apiRequest(`/admin/compliance-days/recalculate/preview${toQuery(params)}`, { signal });
export const recalculateDays = (body, reauthToken) =>
  apiRequest('/admin/compliance-days/recalculate', { method: 'POST', body, headers: reauthHeader(reauthToken) });
