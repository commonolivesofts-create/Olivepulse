import { apiRequest, apiUrl, downloadFile } from '../../services/apiClient.js';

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

/* Stage 8C — leave requests. */
export const previewLeave = (body) => apiRequest('/leave/requests/preview', { method: 'POST', body });
export const applyLeave = (body) => apiRequest('/leave/requests', { method: 'POST', body });
export const listMyLeaveRequests = (params, signal) => apiRequest(`/leave/requests/mine?${q(params)}`, { signal });
export const listLeaveApprovals = (entityId, signal) =>
  apiRequest(`/leave/requests/approvals?${q({ entityId })}`, { signal });
export const listTeamLeaveRequests = (params, signal) => apiRequest(`/leave/requests?${q(params)}`, { signal });
export const fetchLeaveRequest = (id, signal) => apiRequest(`/leave/requests/${id}`, { signal });
export const decideLeave = (id, decision, remark) =>
  apiRequest(`/leave/requests/${id}/decide`, { method: 'POST', body: { decision, remark: remark || undefined } });
export const cancelLeave = (id, reason) =>
  apiRequest(`/leave/requests/${id}/cancel`, { method: 'POST', body: { reason } });
export const attachLeaveFile = (id, file) => {
  const body = new FormData();
  body.append('file', file);
  return apiRequest(`/leave/requests/${id}/attachments`, { method: 'POST', body });
};
export const removeLeaveFile = (id, fileId) =>
  apiRequest(`/leave/requests/${id}/attachments/${fileId}`, { method: 'DELETE' });
export const leaveFileUrl = (id, fileId) => apiUrl(`/leave/requests/${id}/attachments/${fileId}`);

/* Stage 8E — calendar and reports. */
export const fetchLeaveCalendar = (params, signal) => apiRequest(`/leave/calendar?${q(params)}`, { signal });
export const fetchLeaveBalanceReport = (params, signal) =>
  apiRequest(`/leave/reports/balances?${q(params)}`, { signal });
export const downloadLeaveBalanceReport = (params) =>
  downloadFile(`/leave/reports/balances?${q({ ...params, format: 'xlsx' })}`);
export const downloadLeaveRegister = (params) => downloadFile(`/leave/reports/register?${q(params)}`);

/* Enhancement stage 3 — Annual Paid Leave (every write previews unless `confirm: true`). */
export const fetchAnnualLeave = (params, signal) => apiRequest(`/leave/annual?${q(params)}`, { signal });
export const allocateAnnualLeave = (body) => apiRequest('/leave/annual/allocate', { method: 'POST', body });
export const setAnnualEntitlement = (body) => apiRequest('/leave/annual/entitlement', { method: 'POST', body });
