import { apiRequest } from '../../services/apiClient.js';

const q = (params) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, value);
  }
  return search.toString();
};

/** Stage 8A — leave setup and balances. */
export const listLeaveTypes = (entityId, signal) => apiRequest(`/leave/types?${q({ entityId })}`, { signal });
export const createLeaveType = (body) => apiRequest('/leave/types', { method: 'POST', body });
export const updateLeaveType = (id, body) => apiRequest(`/leave/types/${id}`, { method: 'PATCH', body });
export const listLeavePolicies = (entityId, signal) => apiRequest(`/leave/policies?${q({ entityId })}`, { signal });
export const createLeavePolicy = (body) => apiRequest('/leave/policies', { method: 'POST', body });
export const updateLeavePolicy = (id, body) => apiRequest(`/leave/policies/${id}`, { method: 'PATCH', body });

export const fetchLeaveBalances = (params, signal) => apiRequest(`/leave/balances?${q(params)}`, { signal });
export const fetchTeamLeaveBalances = (params, signal) => apiRequest(`/leave/balances/team?${q(params)}`, { signal });
export const fetchLeaveLedger = (params, signal) => apiRequest(`/leave/ledger?${q(params)}`, { signal });
export const setLeaveOpening = (body) => apiRequest('/leave/balances/opening', { method: 'POST', body });
export const adjustLeaveBalance = (body) => apiRequest('/leave/balances/adjust', { method: 'POST', body });

/* Stage 8B — credits and year end. */
export const runLeaveCredits = (body) => apiRequest('/leave/credits/run', { method: 'POST', body });
export const runLeaveYearEnd = (body) => apiRequest('/leave/credits/year-end', { method: 'POST', body });
export const fetchCreditSettings = (signal) => apiRequest('/leave/credits/settings', { signal });
export const saveCreditSettings = (autoEnabled) =>
  apiRequest('/leave/credits/settings', { method: 'PUT', body: { autoEnabled } });
