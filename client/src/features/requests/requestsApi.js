import { apiRequest, apiUrl } from '../../services/apiClient.js';

const q = (params) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, value);
  }
  return search.toString();
};

/** Stage 12A — request setup. */
export const listRequestTypes = (params, signal) => apiRequest(`/request-types?${q(params)}`, { signal });
export const createRequestType = (body) => apiRequest('/request-types', { method: 'POST', body });
export const updateRequestType = (id, body) => apiRequest(`/request-types/${id}`, { method: 'PATCH', body });
export const fetchApprovalSteps = (params, signal) => apiRequest(`/approval-steps?${q(params)}`, { signal });
export const saveApprovalSteps = (body) => apiRequest('/approval-steps', { method: 'PUT', body });
export const listDelegations = (signal) => apiRequest('/approval-delegations', { signal });
export const fetchApproverCandidates = (signal) => apiRequest('/approval-delegations/candidates', { signal });
export const createDelegation = (body) => apiRequest('/approval-delegations', { method: 'POST', body });
export const revokeDelegation = (id) => apiRequest(`/approval-delegations/${id}/revoke`, { method: 'POST' });

/** Stage 12B — requests and approvals. */
export const fetchRequestFormOptions = (entityId, signal) =>
  apiRequest(`/hr-requests/form-options?${q({ entityId })}`, { signal });
export const listMyRequests = (params, signal) => apiRequest(`/my-requests?${q(params)}`, { signal });
export const listMyApprovals = (params, signal) => apiRequest(`/my-approvals?${q(params)}`, { signal });
export const listAllRequests = (params, signal) => apiRequest(`/hr-requests?${q(params)}`, { signal });
export const fetchHrRequest = (id, signal) => apiRequest(`/hr-requests/${id}`, { signal });
export const submitHrRequest = (body) => apiRequest('/hr-requests', { method: 'POST', body });
export const decideHrRequest = (id, decision, remark) =>
  apiRequest(`/hr-requests/${id}/decide`, { method: 'POST', body: { decision, remark: remark || undefined } });
export const cancelHrRequest = (id, reason) =>
  apiRequest(`/hr-requests/${id}/cancel`, { method: 'POST', body: { reason } });
export const attachHrRequestFile = (id, file) => {
  const body = new FormData();
  body.append('file', file);
  return apiRequest(`/hr-requests/${id}/attachments`, { method: 'POST', body });
};
export const removeHrRequestFile = (id, fileId) =>
  apiRequest(`/hr-requests/${id}/attachments/${fileId}`, { method: 'DELETE' });
export const hrRequestFileUrl = (id, fileId) => apiUrl(`/hr-requests/${id}/attachments/${fileId}`);

/** Stage 12C — applying, bulk decisions, overtime. */
export const applyHrRequest = (id) => apiRequest(`/hr-requests/${id}/apply`, { method: 'POST' });
export const bulkDecideRequests = (body) => apiRequest('/hr-requests/bulk-decide', { method: 'POST', body });
export const fetchOvertimeReport = (params, signal) => apiRequest(`/hr-requests/overtime?${q(params)}`, { signal });
