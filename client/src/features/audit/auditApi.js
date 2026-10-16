import { apiRequest } from '../../services/apiClient.js';

const toQuery = (params) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, value);
  }
  const text = search.toString();
  return text ? `?${text}` : '';
};

export const fetchAudit = (params, signal) => apiRequest(`/admin/audit${toQuery(params)}`, { signal });
export const fetchAuditActions = (signal) => apiRequest('/admin/audit/actions', { signal });
export const fetchEmployeeAudit = (employeeId, params, signal) =>
  apiRequest(`/employees/${employeeId}/audit${toQuery(params)}`, { signal });
