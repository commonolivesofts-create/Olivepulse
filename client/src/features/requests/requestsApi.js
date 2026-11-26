import { apiRequest } from '../../services/apiClient.js';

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
