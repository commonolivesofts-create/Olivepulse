import { apiRequest } from '../../services/apiClient.js';

export const fetchAllSessions = ({ q, page, limit }, signal) => {
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (page) params.set('page', page);
  if (limit) params.set('limit', limit);
  return apiRequest(`/admin/sessions?${params}`, { signal });
};
export const revokeAnySession = (id) => apiRequest(`/admin/sessions/${id}`, { method: 'DELETE' });
export const revokeEmployeeSessions = (employeeId) =>
  apiRequest(`/employees/${employeeId}/revoke-sessions`, { method: 'POST' });
