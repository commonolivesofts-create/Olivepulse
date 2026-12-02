import { apiRequest } from '../../services/apiClient.js';

const toQuery = (params) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, value);
  }
  const text = search.toString();
  return text ? `?${text}` : '';
};

export const listEmployees = (params, signal) => apiRequest(`/employees${toQuery(params)}`, { signal });
export const fetchEmployee = (id, signal) => apiRequest(`/employees/${id}`, { signal });
/** `filter`: { workspace: 'tasks' } or { entityId } (usePeopleFilter), so counts follow the workspace. */
export const fetchSummary = (signal, filter = {}) => apiRequest(`/employees/summary${toQuery(filter)}`, { signal });
export const fetchTree = (signal, filter = {}) => apiRequest(`/employees/tree${toQuery(filter)}`, { signal });
export const fetchManagerOptions = (signal) => apiRequest('/employees/options?managersOnly=true', { signal });
export const fetchFormOptions = (signal) => apiRequest('/employees/form-options', { signal });

export const createEmployee = (body) => apiRequest('/employees', { method: 'POST', body });
export const updateEmployee = (id, body) => apiRequest(`/employees/${id}`, { method: 'PATCH', body });
export const changeManager = (id, managerEmployeeId) =>
  apiRequest(`/employees/${id}/manager`, { method: 'PATCH', body: { managerEmployeeId } });
export const changeStatus = (id, body) => apiRequest(`/employees/${id}/status`, { method: 'PATCH', body });
export const setReportsPolicy = (id, dailyRequirementOverride) =>
  apiRequest(`/employees/${id}/reports-policy`, { method: 'PATCH', body: { dailyRequirementOverride } });
export const resendInvite = (id) => apiRequest(`/employees/${id}/resend-invite`, { method: 'POST' });
