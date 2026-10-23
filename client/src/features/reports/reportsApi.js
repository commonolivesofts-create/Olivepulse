import { apiRequest, downloadFile } from '../../services/apiClient.js';

const toQuery = (params) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, value);
  }
  const text = search.toString();
  return text ? `?${text}` : '';
};

export const fetchReportOptions = (signal) => apiRequest('/reports/options', { signal });

/** One page of a report, e.g. fetchReport('/daily-compliance', { period: 'this_month' }). */
export const fetchReport = (path, params, signal) => apiRequest(`/reports${path}${toQuery(params)}`, { signal });

const csvQuery = (params) => toQuery({ ...params, page: undefined, limit: undefined, format: 'csv' });

/** "Email report" (D-134): the same address and query as the download, plus /email. */
export const emailReport = (path, params, to) =>
  apiRequest(`/reports${path}/email${csvQuery(params)}`, { method: 'POST', body: { to } });
export const fetchEmailOptions = (signal) => apiRequest('/reports/email-options', { signal });
export const fetchReportSettings = (signal) => apiRequest('/admin/settings/reports', { signal });
export const saveReportSettings = (body) => apiRequest('/admin/settings/reports', { method: 'PUT', body });

/** The same report with the same filters as CSV: every row, no paging (D-79). */
export const downloadReport = (path, params) => downloadFile(`/reports${path}${csvQuery(params)}`);
