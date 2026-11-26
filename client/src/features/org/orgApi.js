import { apiRequest } from '../../services/apiClient.js';

const q = (params) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, value);
  }
  return search.toString();
};

/** Stage 11A — organisation masters (one set of calls for every list). */
export const listOrgMaster = (kind, params, signal) => apiRequest(`/org/${kind}?${q(params)}`, { signal });
export const createOrgMaster = (kind, body) => apiRequest(`/org/${kind}`, { method: 'POST', body });
export const updateOrgMaster = (kind, id, body) => apiRequest(`/org/${kind}/${id}`, { method: 'PATCH', body });
