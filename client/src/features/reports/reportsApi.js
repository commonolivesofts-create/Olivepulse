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

/** The same report with the same filters as CSV: every row, no paging (D-79). */
export const downloadReport = (path, params) =>
  downloadFile(`/reports${path}${toQuery({ ...params, page: undefined, limit: undefined, format: 'csv' })}`);
